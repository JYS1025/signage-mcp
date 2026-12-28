import { basename, isAbsolute, join, resolve } from "node:path";
import { constants, lstatSync, mkdirSync, mkdtempSync, realpathSync, rmSync, rmdirSync, statSync } from "node:fs";
import { open } from "node:fs/promises";
import { createHash } from "node:crypto";
import { z } from "zod";
import { PNG } from "pngjs";
import { detectIllustrator } from "#mcp/illustrator/bridge/detect.js";
import { AppleScriptAdapter } from "#mcp/illustrator/bridge/applescript-adapter.js";
import { ComAdapter } from "#mcp/illustrator/bridge/com-adapter.js";
import { parseEnvelope, withTimeout } from "#mcp/illustrator/bridge/bridge.js";
import { fresh, hash, put, readLocal, safeDir } from "../checkpoint.js";
import { DeskError } from "../errors.js";
import { InspectionSchema } from "../render.js";
import { inspectContent } from "../quality.js";
import type { Brief } from "../brief.js";
import type { DesignPlan } from "#mcp/schemas/design-plan.js";
import { nativeJob } from "../native.js";
import { compose, problem, type Command } from "./script.js";
import { snapshot, selectedItem, inside, ptPerMm, type Snapshot, type Edit } from "./selection.js";
import { nativePage } from "../catalog/artwork.js";
import type { DrawingReader } from "../catalog/review-sheet.js";

export const runId = z.string().regex(/^session-\d{14}-[a-zA-Z0-9]{6}$/);
const preview = z
  .object({ bytes: z.number().int().positive(), width: z.number().int().min(32).max(1800) })
  .strict();
const common = z.object({
  stamp: z.string(),
  version: z.string(),
  bytes: z.number().positive().int(),
  originalOpen: z.literal(true),
  approvedForProduction: z.literal(false),
  after: preview,
});
const receipt = z.discriminatedUnion("operation", [
  common
    .extend({ operation: z.literal("copy"), before: preview, edited: z.array(selectedItem).min(1).max(4) })
    .strict(),
  common.extend({ operation: z.literal("create"), inspection: InspectionSchema }).strict(),
]);
export type Work =
  | { operation: "copy"; state: Snapshot; edits: Edit[]; sha256: string }
  | { operation: "create"; brief: Brief; plan: DesignPlan; version: "v001" | "v002" };
export type Saved = {
  folderId: string;
  file: string;
  before?: Buffer;
  after: Buffer;
  edited?: Snapshot["selected"];
};
export type HostInfo = { available: boolean; running: boolean; connection: "applescript" | "com" | "none" };
export interface Host {
  status(): Promise<HostInfo>;
  inspect(privatePanel: boolean): Promise<{ state: Snapshot; sha256: string } | null>;
  perform(work: Work): Promise<Saved | null>;
}
function assertLocal(p: string) {
  const normal = (str: string) => (process.platform === "win32" ? str.normalize().toLowerCase() : str.normalize());
  if (!isAbsolute(p) || /^[/\\]{2}/.test(p) || !/\.ai$/i.test(p) || normal(resolve(p)) !== normal(realpathSync(p)))
    throw problem("saved");
}
export async function fingerprint(path: string, expected?: number, pdf = false) {
  assertLocal(path);
  const before = lstatSync(path);
  if (
    !before.isFile() ||
    before.isSymbolicLink() ||
    before.size === 0 ||
    before.size > 256 * 1024 ** 2 ||
    (expected !== undefined && before.size !== expected)
  )
    throw problem("saved");
  const fd = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const check = await fd.stat();
    const same = (a: typeof check) =>
      a.isFile() &&
      a.size === before.size &&
      a.dev === before.dev &&
      a.ino === before.ino &&
      a.mtimeMs === before.mtimeMs &&
      a.ctimeMs === before.ctimeMs;
    if (!same(check)) throw problem("stale");
    if (pdf) {
      const bytes = Buffer.alloc(5);
      await fd.read(bytes, 0, 5, 0);
      if (check.size < 1024 || bytes.toString() !== "%PDF-") throw problem("output");
    }
    const sha = createHash("sha256");
    const stream = fd.createReadStream({ autoClose: false, start: 0 });
    for await (const bytes of stream) sha.update(bytes);
    if (!same(await fd.stat()) || !same(lstatSync(path))) throw problem("stale");
    return sha.digest("hex");
  } finally {
    await fd.close();
  }
}
export function readImage(filename: string, expected: { bytes: number; width: number }, ratio: number) {
  const data = readLocal(filename, 16 * 1024 ** 2);
  if (
    data.length !== expected.bytes ||
    data.length < 24 ||
    Math.abs(data.readUInt32BE(16) - expected.width) > 2 ||
    Math.abs(data.readUInt32BE(20) - expected.width / ratio) > 2 ||
    data.readUInt32BE(20) > 1802
  )
    throw problem("preview");
  const image = PNG.sync.read(data);
  if (!image.width || !image.height || image.width * image.height > 1802 * 1802) throw problem("preview");
  return data;
}
export function verifyEdit(current: Snapshot, edits: Edit[], after: unknown) {
  const items = z.array(selectedItem).length(edits.length).parse(after);
  for (const [ix, e] of edits.entries()) {
    const before = current.selected["ABCD".indexOf(e.key)]!,
      now = items[ix]!;
    const b = before.bounds,
      c = now.bounds,
      scale = (e.scale ?? 100) / 100;
    if (
      before.uuid !== now.uuid ||
      before.kind !== now.kind ||
      before.layer !== now.layer ||
      before.label !== now.label ||
      !inside(current, c)
    )
      throw problem("identity");
    const cx =
      (["center", "centerX"].includes(e.align ?? "") ? current.width / 2 : b.x + b.width / 2) +
      (e.dxMm ?? 0) * ptPerMm;
    const cy =
      (["center", "centerY"].includes(e.align ?? "") ? current.height / 2 : b.y + b.height / 2) +
      (e.dyMm ?? 0) * ptPerMm;
    if (Math.abs(c.x + c.width / 2 - cx) > 0.1 || Math.abs(c.y + c.height / 2 - cy) > 0.1)
      throw problem("geometry");
    if (before.text) {
      if (
        now.text?.value !== (e.replace ?? before.text.value) ||
        now.text.font !== before.text.font ||
        Math.abs(now.text.size - before.text.size * scale) > 0.05 ||
        now.text.tracking !== before.text.tracking + (e.tracking ?? 0)
      )
        throw problem("font");
    } else if (
      now.text ||
      Math.abs(b.width * scale - c.width) > 0.21 ||
      Math.abs(b.height * scale - c.height) > 0.21
    )
      throw problem("geometry");
  }
}
const under = (root: string) => {
  mkdirSync(root, { recursive: true, mode: 0o700 });
  return safeDir(root);
};

// Never clear a replaced folder or erase files left by an interrupted operation.
function releaseEmpty(path: string, reserved: { dev: number; ino: number }) {
  try {
    const now = lstatSync(path);
    if (now.isDirectory() && now.dev === reserved.dev && now.ino === reserved.ino && safeDir(path) === path)
      rmdirSync(path);
  } catch {
    throw problem("destination");
  }
}

export class IllustratorHost implements Host {
  private uncertain = false;
  constructor(
    private root: string,
    private shared = root
  ) {}
  async status() {
    const host = await detectIllustrator();
    return {
      available: host.automationAvailable,
      running: host.running,
      connection: host.bridge ?? ("none" as const),
    };
  }
  // Each chat client launches a separate MCP process. A per-session queue alone cannot serialize them.
  private async exclusive<T>(work: (bridge: "applescript" | "com") => Promise<T>) {
    if (this.uncertain)
      throw new DeskError(
        "이전 요청의 완료 여부를 확인할 수 없어요. Illustrator와 작업 폴더를 확인한 뒤 새 대화에서 시작해 주세요."
      );
    const info = await this.status();
    if (!info.running || !info.available || info.connection === "none")
      throw new DeskError("실행 중인 Illustrator를 찾지 못했어요. Illustrator를 열고 다시 확인해 주세요.");
    const lock = join(under(this.shared), ".illustrator-busy");
    try {
      mkdirSync(lock, { mode: 0o700 });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "EEXIST")
        throw new DeskError(
          "다른 대화에서 작업 중이거나 이전 작업이 중단됐어요. Illustrator와 작업 폴더를 확인해 주세요."
        );
      throw problem("destination");
    }
    const reserved = lstatSync(lock);
    try {
      return await work(info.connection);
    } finally {
      releaseEmpty(lock, reserved);
    }
  }
  private async run<T = unknown>(
    command: Command,
    bridge: "applescript" | "com",
    collect?: (response: unknown, dir: string) => T
  ): Promise<T | null> {
    const dir = mkdtempSync(join(under(this.root), "bridge-"));
    const file = join(dir, "result.json");
    const adapter =
      bridge === "com" ? new ComAdapter({ autoLaunch: false }) : new AppleScriptAdapter({ autoLaunch: false });
    try {
      const script = compose(command, file),
        timeoutMs = command.op === "inspect" && command.privatePanel ? 20000 : 150000;
      const raw = await withTimeout(
        adapter.execute({ op: "signage_" + command.op, args: {}, script, resultPath: file, timeoutMs }),
        timeoutMs + 1500
      );
      if (raw.length > 2 * 1024 ** 2) throw problem("stopped");
      const res = parseEnvelope(raw.replace(/^\uFEFF/, ""));
      if (!res.ok) {
        const code = res.error?.code ?? "stopped";
        if (code === "BRIDGE_UNAVAILABLE") {
          this.uncertain = true;
          throw new DeskError(
            "Illustrator의 자동화 연결을 확인해 주세요. 다른 앱이 요청을 차단했거나 기다리는 대화상자가 있을 수 있습니다."
          );
        }
        if (["ILLUSTRATOR_SCRIPT_ERROR", "BRIDGE_TIMEOUT"].includes(code)) this.uncertain = true;
        throw problem(code);
      }
      if (res.warnings?.length || !res.data) throw problem("stopped");
      if (
        z
          .object({ cancelled: z.literal(true) })
          .strict()
          .safeParse(res.data).success
      )
        return null;
      return collect ? collect(res.data, dir) : (res.data as T);
    } catch (err) {
      if (err instanceof DeskError) throw err;
      this.uncertain = true;
      throw problem("stopped");
    } finally {
      // Scratch belongs to this call only. Never remove any user output or open files.
      rmSync(dir, { recursive: true, force: true });
    }
  }
  readonly readDrawings: DrawingReader = async (files) =>
    this.exclusive(async (bridge) => {
      const list = z
        .array(
          z
            .object({
              path: z.string().max(2048),
              bytes: z
                .number()
                .int()
                .positive()
                .max(96 * 1024 ** 2),
            })
            .strict()
        )
        .min(1)
        .max(12)
        .parse(files);
      for (const f of list) {
        assertLocal(f.path);
        const status = lstatSync(f.path);
        if (!status.isFile() || status.nlink !== 1 || status.size !== f.bytes) throw problem("stale");
      }
      return this.run({ op: "study", files: list }, bridge, (data, dir) => {
        const { boards } = z
          .object({ boards: z.array(nativePage).length(list.length) })
          .strict()
          .parse(data);
        if (safeDir(dir) !== dir) throw problem("destination");
        return boards.map((info, i) => {
          const path = join(dir, "art-" + i + ".png");
          if (info.index !== i || lstatSync(path).nlink !== 1) throw problem("preview");
          return { info, preview: readImage(path, info, info.widthPt / info.heightPt) };
        });
      });
    });
  async inspect(privatePanel: boolean) {
    return this.exclusive(async (bridge) => {
      const response = await this.run({ op: "inspect", privatePanel }, bridge);
      if (!response) return null;
      const state = snapshot.parse(response);
      if (basename(state.path).normalize() !== state.name.normalize()) throw problem("saved");
      return { state, sha256: await fingerprint(state.path, state.bytes) };
    });
  }
  async perform(work: Work): Promise<Saved | null> {
    return this.exclusive((bridge) => this.save(work, bridge));
  }
  private async save(work: Work, bridge: "applescript" | "com"): Promise<Saved | null> {
    if (work.operation === "copy" && (await fingerprint(work.state.path, work.state.bytes)) !== work.sha256)
      throw problem("stale");
    const dir = fresh("session", under(this.root)),
      folderId = runId.parse(basename(dir)),
      stamp = folderId.slice("session-".length);
    const args =
      work.operation === "copy"
        ? { op: "copy" as const, edits: work.edits, state: work.state, folder: dir, stamp }
        : { op: "create" as const, job: nativeJob(work.brief, work.plan, work.version), folder: dir, stamp };
    const reserved = lstatSync(dir);
    const output = await this.run(args, bridge);
    if (!output) {
      // Explicit cancel only. rmdir never removes files. Leave unknown and partial results for review.
      releaseEmpty(dir, reserved);
      return null;
    }
    const record = receipt.parse(output);
    if (record.stamp !== stamp || record.operation !== work.operation || safeDir(dir) !== dir)
      throw problem("destination");
    const file = "edit-" + stamp + ".ai",
      final = await fingerprint(join(dir, file), record.bytes, true);
    let before: Buffer | undefined, ratio: number;
    if (work.operation === "copy" && record.operation === "copy") {
      const original = await fingerprint(work.state.path, work.state.bytes);
      const duplicate = await fingerprint(join(dir, "base-" + stamp + ".ai"), work.state.bytes);
      if (original !== work.sha256 || duplicate !== original || original === final) throw problem("mismatch");
      verifyEdit(work.state, work.edits, record.edited);
      ratio = work.state.width / work.state.height;
      before = readImage(join(dir, "before.png"), record.before, ratio);
    } else if (work.operation === "create" && record.operation === "create") {
      if (
        record.inspection.source !== "illustrator" ||
        inspectContent(work.brief, work.plan, record.inspection).length
      )
        throw problem("mismatch");
      ratio = work.brief.productionWidthMm / work.brief.productionHeightMm;
    } else throw problem("mismatch");
    const after = readImage(join(dir, "after.png"), record.after, ratio);
    if (before && PNG.sync.read(after).data.equals(PNG.sync.read(before).data)) throw problem("unchanged");
    if (statSync(join(dir, file)).size !== record.bytes) throw problem("output");
    put(dir, "receipt.json", {
      operation: work.operation,
      version: record.version,
      approvedForProduction: false,
      ...(work.operation === "copy"
        ? { changes: work.edits, sourceSha256: work.sha256, before: hash(before!) }
        : { brief: work.brief, candidate: work.version }),
      created: Date.now(),
      file,
      sha256: final,
      after: hash(after),
    });
    return { folderId, file, before, after, ...(record.operation === "copy" ? { edited: record.edited } : {}) };
  }
}
