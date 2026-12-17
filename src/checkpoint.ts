import {
  constants,
  copyFileSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { BriefSchema, dimensions } from "./brief.js";
import { compileChecked, validated } from "./design.js";
import { InspectionSchema, widths, previewFile } from "./render.js";
import { evaluate } from "./quality.js";
import type { Version } from "./native.js";

export function hash(bytes: Buffer | string) {
  return createHash("sha256").update(bytes).digest("hex");
}
export function put(dir: string, name: string, value: unknown) {
  if (!/^[a-zA-Z0-9_-]+\.[a-z0-9]+$/.test(name)) throw Error("파일명 오류");
  const data = Buffer.isBuffer(value) || typeof value === "string" ? value : JSON.stringify(value, null, 2) + "\n";
  writeFileSync(join(dir, name), data, { flag: "wx", mode: 0o600 });
}

export function safeDir(dir: string) {
  const s = lstatSync(dir);
  if (s.isSymbolicLink() || !s.isDirectory()) throw Error("실제 로컬 디렉터리가 필요합니다.");
  return realpathSync(dir);
}
export function fresh(prefix: string, parent = resolve("output")) {
  if (!/^[a-z0-9-]+$/.test(prefix)) throw Error("잘못된 작업명");
  mkdirSync(parent, { recursive: true, mode: 0o700 });
  return mkdtempSync(
    join(safeDir(parent), prefix + "-" + new Date().toISOString().replace(/\D/g, "").slice(0, 14) + "-")
  );
}
export function readLocal(path: string, limit = 32 * 1024 * 1024) {
  const info = lstatSync(path);
  if (info.isSymbolicLink() || !info.isFile() || info.size > limit || info.size === 0)
    throw Error("읽을 수 없는 파일 " + path);
  return readFileSync(path);
}
const parse = (dir: string, name: string) => JSON.parse(readLocal(join(dir, name)).toString("utf8")) as unknown;
const schema = z
  .object({
    version: z.enum(["v001", "v002"]),
    mode: z.enum(["mock", "illustrator"]),
    productionApproved: z.literal(false),
    files: z.record(z.string().regex(/^[a-f0-9]{64}$/)),
    parentSha256: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .nullable(),
  })
  .strict()
  .refine((c) => (c.version === "v001") === (c.parentSha256 === null), "이전 버전 연결값이 올바르지 않습니다.");
type Mode = z.infer<typeof schema>["mode"];
function fileNames(version: Version, mode: Mode) {
  const common = [
    "brief.json",
    "plan.json",
    "compiled.json",
    "dimensions.json",
    "inspection.json",
    "evaluation.json",
    ...widths.map(previewFile),
  ];
  if (version === "v002") common.push("revision.json");
  return [
    ...common,
    ...(mode === "mock"
      ? ["mock-mcp.json"]
      : ["editable.ai", "native.json", ...(version === "v002" ? ["outline-review.ai"] : [])]),
  ].sort();
}
function digest(dir: string, version: Version, mode: Mode) {
  const list = fileNames(version, mode);
  const found = readdirSync(dir)
    .filter((name) => name !== "checkpoint.json" && name !== ".DS_Store")
    .sort();
  if (!isDeepStrictEqual(found, list)) throw Error("체크포인트 파일 목록 불일치 " + version);
  return Object.fromEntries(list.map((name) => [name, hash(readLocal(join(dir, name)))]));
}
export function seal(dir: string, version: Version, mode: Mode, parentSha256: string | null) {
  put(dir, "checkpoint.json", {
    version,
    mode,
    productionApproved: false,
    files: digest(dir, version, mode),
    parentSha256,
  });
  return verify(dir);
}
export function verify(input: string) {
  const dir = safeDir(input);
  const path = join(dir, "checkpoint.json");
  const bytes = readLocal(path);
  const checkpoint = schema.parse(JSON.parse(bytes.toString("utf8")));
  if (!isDeepStrictEqual(checkpoint.files, digest(dir, checkpoint.version, checkpoint.mode)))
    throw Error("체크포인트 해시 불일치");
  const b = BriefSchema.parse(parse(dir, "brief.json"));
  const plan = validated(parse(dir, "plan.json"));
  const doc = InspectionSchema.parse(parse(dir, "inspection.json"));
  const images = new Map(widths.map((w) => [w, readLocal(join(dir, previewFile(w)))]));
  const review = evaluate(b, plan, doc, images);
  const frozen = (v: unknown) => JSON.parse(JSON.stringify(v)) as unknown;
  if (
    doc.source !== (checkpoint.mode === "mock" ? "local-fontkit" : "illustrator") ||
    !isDeepStrictEqual(frozen(dimensions(b)), parse(dir, "dimensions.json")) ||
    !isDeepStrictEqual(frozen(compileChecked(plan)), parse(dir, "compiled.json")) ||
    !isDeepStrictEqual(frozen(review), parse(dir, "evaluation.json"))
  )
    throw Error("체크포인트 내용 또는 출처 불일치");
  return {
    version: checkpoint.version,
    mode: checkpoint.mode,
    sha256: hash(bytes),
    parentSha256: checkpoint.parentSha256,
    productionApproved: false,
  };
}
export function restore(input: string, parent?: string) {
  const dir = safeDir(input);
  const ref = verify(dir);
  const restored = fresh("restored", parent);
  for (const name of [...fileNames(ref.version, ref.mode), "checkpoint.json"])
    copyFileSync(join(dir, name), join(restored, name), constants.COPYFILE_EXCL);
  if (verify(restored).sha256 !== ref.sha256) throw Error("복원 검증 실패");
  return restored;
}
