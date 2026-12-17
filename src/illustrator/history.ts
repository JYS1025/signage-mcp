import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { PNG } from "pngjs";
import { BriefSchema } from "../brief.js";
import { hash, readLocal, safeDir } from "../checkpoint.js";
import { digest } from "../catalog/features.js";
import { DeskError } from "../errors.js";
import { runId, fingerprint } from "./adapter.js";
import { changes } from "./selection.js";

const common = z.object({
  created: z.number().int().positive().max(8640000000000000),
  version: z.string().min(1).max(64),
  file: z.string().regex(/^edit-\d{14}-[a-zA-Z0-9]{6}\.ai$/),
  after: digest,
  sha256: digest,
  approvedForProduction: z.literal(false),
});
const entry = z.discriminatedUnion("operation", [
  common.extend({ operation: z.literal("copy"), before: digest, sourceSha256: digest, changes }).strict(),
  common
    .extend({ operation: z.literal("create"), candidate: z.enum(["v001", "v002"]), brief: BriefSchema })
    .strict(),
]);
const bad = () => new DeskError("Illustrator 기록과 파일이 일치하지 않아요. 작업 폴더를 확인하세요.");
function record(root: string, id: string) {
  const folder = safeDir(join(safeDir(root), runId.parse(id)));
  const value = entry.parse(JSON.parse(readLocal(join(folder, "receipt.json"), 128 * 1024).toString("utf8")));
  if (value.file !== "edit-" + id.slice("session-".length) + ".ai") throw bad();
  return { folder, value };
}
export function recent(root: string) {
  if (!existsSync(root)) return { items: [], pending: 0 };
  const folders = readdirSync(safeDir(root), { withFileTypes: true }).filter(
    (f) => f.isDirectory() && runId.safeParse(f.name).success
  );
  let pending = 0;
  const items = folders
    .flatMap(({ name: id }) => {
      try {
        const { value: v } = record(root, id);
        return [
          {
            id,
            created: v.created,
            operation: v.operation,
            title: v.operation === "copy" ? "선택 항목 " + v.changes.length + "개 수정" : v.brief.businessName,
          },
        ];
      } catch {
        pending++;
        return [];
      }
    })
    .sort((a, b) => b.created - a.created);
  return { items, pending };
}
export function snapshotPNG(path: string, digest: string) {
  const png = readLocal(path, 16 * 1024 ** 2);
  if (
    hash(png) !== digest ||
    png.length < 33 ||
    png.subarray(0, 16).toString("hex") !== "89504e470d0a1a0a0000000d49484452"
  )
    throw bad();
  if ([png.readUInt32BE(16), png.readUInt32BE(20)].some((x) => x < 1 || x > 1802)) throw bad();
  const decoded = PNG.sync.read(png);
  return { png, decoded };
}
function changesInPixels(a: PNG, b: PNG) {
  if (a.width !== b.width || a.height !== b.height) throw bad();
  let different = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    for (let c = 0; c < 4; c++)
      if (Math.abs(a.data[i + c]! - b.data[i + c]!) >= 8) {
        different++;
        break;
      }
  }
  return (different * 100) / (a.width * a.height);
}
export async function proof(root: string, id: string) {
  try {
    const { folder, value: v } = record(root, id);
    const after = snapshotPNG(join(folder, "after.png"), v.after);
    const before = v.operation === "copy" ? snapshotPNG(join(folder, "before.png"), v.before) : undefined;
    // AI documents can change after a human continues editing them. Never open or modify a document
    // to display a saved preview. Verify the hashes of known files on demand only.
    const match = async (file: string, want: string) =>
      fingerprint(join(folder, file)).then(
        (sha) => sha === want,
        () => false
      );
    const current = await match(v.file, v.sha256);
    const original =
      v.operation === "copy" ? await match(v.file.replace(/^edit-/, "base-"), v.sourceSha256) : null;
    return {
      id,
      version: v.version,
      created: v.created,
      file: v.file,
      current,
      original,
      operation: v.operation,
      before: before?.png,
      after: after.png,
      pixels: before ? changesInPixels(before.decoded, after.decoded) : null,
    };
  } catch {
    throw bad();
  }
}
