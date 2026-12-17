import { existsSync, mkdirSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { z } from "zod";
import { readLocal, safeDir } from "../checkpoint.js";
import { DeskError } from "./network.js";

export const provider = z.enum(["chatgpt", "claude", "gemini", "openai"]);
export type Provider = z.infer<typeof provider>;
// Prior project records and explicit removal still accept the old OpenAI key identifier.
export const activeService = provider.exclude(["openai"]);
const keyService = provider.exclude(["chatgpt"]);
const apiKey = z
  .string()
  .trim()
  .regex(/^[!-~]{12,1024}$/);
export const modelId = z.string().regex(/^[a-zA-Z0-9][\w.:-]{0,119}$/);
export const model = z.object({ id: modelId, name: z.string().min(1).max(180) });
const tokens = z
  .object({
    access: z.string().regex(/^[!-~]{1,32768}$/),
    refresh: z.string().min(1).max(32768),
    idToken: z.string().min(1).max(32768),
    expiresAt: z.number().positive(),
    scopes: z.array(z.string()).max(100),
  })
  .strict();
const account = z
  .object({
    id: z.string().uuid(),
    client: z.string().regex(/^[\w.-]{1,256}$/),
    subject: z.string().min(1).max(512),
    email: z.string().max(320).optional(),
    tokens: tokens.optional(),
    welcomed: z.boolean(),
  })
  .strict();
export type Account = z.infer<typeof account>;
export type Session = z.infer<typeof tokens>;
const secret = z
  .object({
    version: z.literal(1),
    host: z.string().regex(/^urn:uuid:[a-f0-9-]{36}$/),
    accounts: z.array(account).max(50),
    current: z.string().uuid().optional(),
    keys: z.object({ claude: apiKey.optional(), gemini: apiKey.optional(), openai: apiKey.optional() }).strict(),
    selected: provider,
    // Explicitly distinct from the provider selected by the v0.3 API-key flow.
    official: z.enum(["claude", "gemini"]).optional(),
    preferences: z.record(modelId).default({}),
  })
  .strict();
export type Connections = z.infer<typeof secret>;

export interface Cipher {
  enabled(): boolean;
  encrypt(s: string): Buffer;
  decrypt(b: Buffer): string;
}

export class Vault {
  private readonly path: string;
  private data?: Connections;
  constructor(
    dir: string,
    private readonly cipher: Cipher
  ) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    this.path = join(safeDir(dir), "accounts.v1");
  }
  private check() {
    if (!this.cipher.enabled())
      throw new DeskError("이 컴퓨터의 보안 저장소를 열 수 없어요. 로컬 시안은 계속 만들 수 있습니다.");
  }
  read(): Connections {
    if (!this.data) {
      if (!existsSync(this.path)) {
        this.data = {
          version: 1,
          host: "urn:uuid:" + randomUUID(),
          accounts: [],
          keys: {},
          selected: "chatgpt",
          preferences: {},
        };
      } else {
        this.check();
        try {
          this.data = secret.parse(JSON.parse(this.cipher.decrypt(readLocal(this.path, 2 * 1024 * 1024))));
        } catch {
          throw new DeskError(
            "저장된 AI 연결 정보를 확인할 수 없어 그대로 보존했어요. 키체인 접근을 확인해 주세요."
          );
        }
      }
    }
    return structuredClone(this.data);
  }
  write(input: Connections) {
    this.check();
    const next = secret.parse(input);
    const tmp = this.path + "." + randomUUID() + ".tmp";
    let created = false;
    try {
      const sealed = this.cipher.encrypt(JSON.stringify(next));
      if (!sealed.byteLength || sealed.byteLength > 2 * 1024 * 1024) throw Error();
      writeFileSync(tmp, sealed, { mode: 0o600, flag: "wx", flush: true });
      created = true;
      renameSync(tmp, this.path);
      this.data = next;
    } catch {
      if (created)
        try {
          unlinkSync(tmp);
        } catch {}
      throw new DeskError("보안 저장소에 연결 정보를 저장하지 못했어요. 디스크 공간과 키체인을 확인해 주세요.");
    }
  }
}

export function selectedAccount(data: Connections) {
  return data.accounts.find((x) => x.id === data.current);
}
export function permitted(account?: Account) {
  return !!account?.tokens?.scopes.includes("chatgpt.tokens.use.direct");
}
export function preferenceKey(data: Connections) {
  return "chatgpt-" + String(data.current);
}
export function publicConnections(data: Connections) {
  return {
    // v0.3 kept an API selection in "selected". Never use this to choose a model.
    selected: data.official ?? "chatgpt",
    current: data.current,
    accounts: data.accounts.map((a, i) => ({
      id: a.id,
      label: a.email || "ChatGPT 계정 " + (i + 1),
      signedIn: !!a.tokens,
      usable: permitted(a),
    })),
    ready: { chatgpt: permitted(selectedAccount(data)), claude: false, gemini: false },
    external: data.official,
    route: data.official ? (data.preferences["delivery-" + data.official] === "mcp" ? "mcp" : "copy") : undefined,
    inactiveKeys: keyService.options.filter((key) => !!data.keys[key]),
  };
}
