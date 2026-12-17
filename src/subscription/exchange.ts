/* A single, user-approved brief between two local apps. This is not a public
 * server or a model proxy. No host account, credential or project directory
 * is consumed by this module. Nothing is written to the clipboard here. */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { chmodSync } from "node:fs";
import { createServer, createConnection, type Socket, type Server } from "node:net";
import { z } from "zod";
import { DeskError } from "../errors.js";

export const externalHost = z.enum(["claude", "gemini"]);
export type ExternalHost = z.infer<typeof externalHost>;
export const delivery = z.enum(["mcp", "copy"]);
export type Delivery = z.infer<typeof delivery>;
export const transferCode = z.string().regex(/^[a-f0-9]{32}$/);
export const reviewInput = z.object({ code: transferCode }).strict();
export const returnInput = reviewInput.extend({ proposal: z.record(z.unknown()) }).strict();
const read = z.object({ kind: z.literal("brief") }).strict();
const reply = z.object({ kind: z.literal("reply"), proposal: z.record(z.unknown()) }).strict();
const message = z.discriminatedUnion("kind", [read, reply]);
type Call = z.infer<typeof message>;
const response = z.discriminatedUnion("kind", [
  z
    .object({ kind: z.literal("brief"), text: z.string().max(64000), png: z.string().max(1400000).optional() })
    .strict(),
  z.object({ kind: z.literal("received") }).strict(),
  z.object({ kind: z.literal("error"), reason: z.enum(["expired", "format"]) }).strict(),
]);
type Response = z.infer<typeof response>;
const expired = () =>
  new DeskError("요청이 만료됐거나 이미 처리되었습니다. 간판공방에서 새 요청을 확인해 주세요.");
const malformed = () =>
  new DeskError("제안 형식을 확인하지 못했습니다. 요청에서 지정한 항목으로 JSON 한 개만 보내 주세요.");
const remoteError = () =>
  new DeskError("간판공방에서 이 요청을 찾을 수 없어요. 선택한 서비스와 최신 연결 문장을 확인해 주세요.");
const answerLimit = 48000;
const inputLimit = 80 * 1024;
const outputLimit = 2400 * 1024;
export const age = 5 * 60 * 1000;

// Keep the capability out of the filename and the frames. Even an accidental
// connection to a different local pipe cannot disclose or forge the payload.
function route(host: ExternalHost, code: string) {
  const seed = "signage.studio.1/" + host + "/" + transferCode.parse(code);
  const name =
    "sg-" +
    createHash("sha256")
      .update("address/" + seed)
      .digest("hex")
      .slice(0, 40);
  const address = process.platform === "win32" ? "\\\\.\\pipe\\" + name : "/tmp/" + name + ".sock";
  const key = createHash("sha256")
    .update("key/" + seed)
    .digest();
  const seal = (direction: "question" | "answer", value: unknown) => {
    const nonce = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, nonce);
    cipher.setAAD(Buffer.from(direction));
    const body = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
    return Buffer.concat([nonce, cipher.getAuthTag(), body]).toString("base64") + "\n";
  };
  const unseal = (direction: "question" | "answer", line: string): unknown => {
    const data = Buffer.from(line, "base64");
    if (data.length < 30) throw expired();
    const decoder = createDecipheriv("aes-256-gcm", key, data.subarray(0, 12));
    decoder.setAAD(Buffer.from(direction));
    decoder.setAuthTag(data.subarray(12, 28));
    return JSON.parse(Buffer.concat([decoder.update(data.subarray(28)), decoder.final()]).toString("utf8"));
  };
  return { address, seal, unseal };
}
function takeLine(socket: Socket, max: number, consume: (line: string) => void) {
  let line = "",
    done = false;
  socket.setEncoding("ascii");
  socket.setTimeout(6000, () => socket.destroy());
  socket.on("data", (s: string) => {
    if (done || line.length + s.length > max) {
      socket.destroy();
      return;
    }
    line += s;
    const end = line.indexOf("\n");
    if (end < 0) return;
    done = true;
    if (end !== line.length - 1) {
      socket.destroy();
      return;
    }
    try {
      consume(line.slice(0, -1));
    } catch {
      socket.destroy();
    }
  });
}
export async function exchange(host: ExternalHost, code: string, call: Call) {
  const channel = route(externalHost.parse(host), code);
  const payload = message.parse(call);
  const data = channel.seal("question", payload);
  if (data.length > inputLimit) throw malformed();
  return new Promise<Response>((resolve, reject) => {
    const s = createConnection(channel.address);
    const timer = setTimeout(() => s.destroy(), 7000);
    s.once("connect", () => s.write(data));
    s.on("error", () => reject(remoteError()));
    s.on("close", () => {
      clearTimeout(timer);
      reject(remoteError());
    });
    takeLine(s, outputLimit, (line) => {
      const value = response.parse(channel.unseal("answer", line));
      if (value.kind === "error") reject(value.reason === "format" ? malformed() : expired());
      else resolve(value);
      s.end();
    });
  });
}

export type BriefPacket = { text: string; png?: Buffer; accept: (raw: string) => unknown };
export type Stage = "waiting" | "opened" | "ready" | "expired";
export class Review {
  private code = randomBytes(16).toString("hex");
  private socket?: Server;
  private expiry?: NodeJS.Timeout;
  private clients = new Set<Socket>();
  private stage: Stage = "waiting";
  private answer?: string;
  private started = false;
  constructor(
    readonly host: ExternalHost,
    readonly mode: Delivery,
    private tool: BriefPacket,
    readonly until: number,
    private now = Date.now
  ) {}
  private valid() {
    if (this.stage === "expired" || this.now() >= this.until) {
      this.close();
      throw expired();
    }
  }
  status() {
    if (this.now() >= this.until) this.close();
    return { stage: this.stage, until: this.until };
  }
  sentence() {
    this.valid();
    if (!this.started || this.stage !== "waiting") throw expired();
    if (this.mode === "copy") return this.tool.text;
    return (
      "간판공방 요청입니다. signage_request 도구에 code 값 " +
      this.code +
      "를 넣어 한 번 읽어 주세요. 요청 형식대로 만든 JSON 객체를 같은 code와 함께 signage_reply 도구의 proposal에 넣어 주세요. 다른 파일과 도구는 사용하지 말고, 제안을 돌려준 뒤 멈춰 주세요."
    );
  }
  picture() {
    this.valid();
    if (!this.started || this.mode !== "copy" || !this.tool.png) throw expired();
    return this.tool.png;
  }
  async start() {
    this.valid();
    if (this.started) throw expired();
    this.started = true;
    this.expiry = setTimeout(() => this.close(), this.until - this.now());
    this.expiry.unref();
    if (this.mode === "copy") return;
    const chan = route(this.host, this.code);
    const broker = createServer((s) => {
      if (this.clients.size >= 4) {
        s.destroy();
        return;
      }
      this.clients.add(s);
      s.once("close", () => this.clients.delete(s));
      s.on("error", () => s.destroy());
      takeLine(s, inputLimit, (line) => {
        const call = message.parse(chan.unseal("question", line));
        const result = this.handle(call);
        s.end(chan.seal("answer", result));
        if (result.kind === "received") this.stopListening();
      });
    });
    this.socket = broker;
    try {
      await new Promise<void>((resolve, reject) => {
        broker.once("error", reject);
        broker.once("close", () => reject(expired()));
        broker.listen(chan.address, () => {
          try {
            if (this.socket !== broker) {
              broker.close();
              return reject(expired());
            }
            if (process.platform !== "win32") chmodSync(chan.address, 0o600);
            this.valid();
            resolve();
          } catch (err) {
            reject(err);
          }
        });
      });
      broker.on("error", () => this.close());
      this.valid();
    } catch {
      this.close();
      throw new DeskError("이 컴퓨터에서 일회용 연결을 열 수 없어요. 직접 전달을 선택해 주세요.");
    }
  }
  private handle(call: Call): Response {
    if (this.status().stage === "expired") return { kind: "error", reason: "expired" };
    if (call.kind === "brief" && this.stage === "waiting") {
      this.stage = "opened";
      return { kind: "brief", text: this.tool.text, png: this.tool.png?.toString("base64") };
    }
    if (call.kind === "reply" && this.stage === "opened") {
      try {
        this.setAnswer(JSON.stringify(call.proposal));
        return { kind: "received" };
      } catch {
        return { kind: "error", reason: "format" };
      }
    }
    return { kind: "error", reason: "expired" };
  }
  private setAnswer(raw: string) {
    if (!raw.trim() || Buffer.byteLength(raw) > answerLimit) throw malformed();
    // Existing validators are read-only. Recheck at collection to catch changed
    // references, revoked skills or edits made during an external review.
    this.tool.accept(raw);
    this.answer = raw;
    this.stage = "ready";
  }
  manual(raw: string) {
    this.valid();
    if (!this.started || this.mode !== "copy" || this.stage !== "waiting") throw expired();
    this.setAnswer(raw);
  }
  take() {
    this.valid();
    if (this.stage !== "ready" || !this.answer) throw expired();
    try {
      return this.tool.accept(this.answer);
    } finally {
      this.close();
    }
  }
  private stopListening() {
    if (this.socket?.listening) this.socket.close();
    this.socket = undefined;
  }
  close() {
    this.stage = "expired";
    this.stopListening();
    for (const s of this.clients) s.destroy();
    if (this.expiry) clearTimeout(this.expiry);
    this.answer = undefined;
    this.code = "";
    this.tool = {
      text: "",
      accept: () => {
        throw expired();
      },
    };
  }
}
