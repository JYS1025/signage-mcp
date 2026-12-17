import { createHash } from "node:crypto";
import {
  constants,
  createReadStream,
  createWriteStream,
  lstatSync,
  openSync,
  readdirSync,
  realpathSync,
  mkdirSync,
} from "node:fs";
import { extname, isAbsolute, join, relative, resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import { fresh, put, safeDir } from "./checkpoint.js";

function within(dir: string, path: string) {
  const rel = relative(dir, path);
  return !isAbsolute(rel) && !rel.startsWith("..");
}
function source(path: string) {
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  return createReadStream(path, { fd, autoClose: true });
}
async function checksum(path: string) {
  const h = createHash("sha256");
  for await (const chunk of source(path)) h.update(chunk);
  return h.digest("hex");
}

// Staging is a separate, explicit operation. Do not open, rewrite, or transmit input artwork.
export async function stageFolder(
  folder: string,
  parent = resolve("output"),
  limits?: { files: number; bytes: number }
) {
  if (/^(?:\\\\|\/\/)/.test(folder)) throw Error("로컬 폴더를 사용하세요.");
  const base = safeDir(resolve(folder));
  if (within(base, resolve(parent))) throw Error("원본 폴더 안에는 복사본을 만들 수 없습니다.");
  mkdirSync(parent, { recursive: true, mode: 0o700 });
  if (within(base, realpathSync(parent))) throw Error("원본과 출력 경로가 겹칩니다.");
  const dir = fresh("reference-copies", parent);
  if (within(base, dir)) throw Error("원본과 출력 경로가 겹칩니다.");
  const pending = [base];
  const files: { relativePath: string; copy: string; sha256: string; bytes: number; state: string }[] = [];
  let skippedLinks = 0;
  let copied = 0;
  while (pending.length) {
    const path = pending.pop()!;
    if (!within(base, safeDir(path))) throw Error("원본 폴더 경계 오류");
    const entries = readdirSync(path, { withFileTypes: true });
    for (const e of entries) {
      if (e.isSymbolicLink()) {
        skippedLinks++;
        continue;
      }
      if (e.name.startsWith(".")) continue;
      const file = join(path, e.name);
      if (e.isDirectory()) {
        pending.push(file);
        continue;
      }
      const ext = extname(e.name).toLowerCase();
      if (!e.isFile() || ![".ai", ".png", ".pdf", ".jpg", ".jpeg"].includes(ext)) continue;
      const original = lstatSync(file);
      if (!original.isFile() || original.size === 0) throw Error("읽을 수 없는 원본");
      copied += original.size;
      if (limits && (files.length >= limits.files || copied > limits.bytes)) throw Error("등록 한도 초과");
      const name = String(files.length + 1).padStart(6, "0") + ext;
      const copy = join(dir, name);
      await pipeline(source(file), createWriteStream(copy, { mode: 0o600, flags: "wx" }));
      const digest = await checksum(copy);
      const current = lstatSync(file);
      if (
        current.mtimeMs !== original.mtimeMs ||
        current.size !== original.size ||
        digest !== (await checksum(file))
      )
        throw Error("복사 중 원본이 바뀌었거나 해시가 다릅니다.");
      files.push({
        relativePath: relative(base, file),
        copy: name,
        sha256: digest,
        bytes: original.size,
        state: ext === ".ai" ? "pending-illustrator" : "preview-only",
      });
    }
  }
  put(dir, "manifest.json", { files, skippedLinks, analysisPerformed: false, externalTransfer: false });
  return { dir, count: files.length, skippedLinks, analysisPerformed: false };
}
