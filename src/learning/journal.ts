import { createHmac, randomBytes } from "node:crypto";
import { chmodSync, lstatSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { safeDir } from "../checkpoint.js";
import { DeskError } from "../errors.js";
import { digest, kind, sector, tone } from "../catalog/features.js";
import { metric } from "../catalog/lab.js";
import { traitSchema, visualRule } from "./visual-study.js";
import { modelId } from "./vision.js";
import { comparison } from "./ranker.js";

export const signType = kind.exclude(["unknown"]);
export const group = z.object({ category: sector, kind: signType }).strict();
export const reviewId = z.string().regex(/^검토-[1-9]\d{3}-[1-9]\d{3}$/u);
export const reasons = {
  readability: "읽기 쉬움",
  balance: "시각적 균형",
  hierarchy: "강조 순서",
  spacing: "여백과 자간",
  customer: "이번 고객의 요청",
  site: "이번 현장 조건",
  brand: "지정 브랜드 규정",
} as const;
export const reason = z.enum(["readability", "balance", "hierarchy", "spacing", "customer", "site", "brand"]);
export const verdict = z.enum(["accept", "reject"]);
export const objectRole = z.enum(["name", "logo", "phone"]);
export const setting = z.enum(["namePercent", "logoPercent", "tracking", "scale", "dx", "dy", "letterGap"]);
const signed = z.number().finite().min(-10000).max(10000);
const change = z.object({ key: setting, from: signed, to: signed }).strict();
export type Change = z.infer<typeof change>;
export const profile = group
  .extend({
    type: z.literal("guide"),
    folder: reviewId,
    document: digest,
    structure: digest.optional(),
    database: digest,
    manual: digest,
    shelf: z.object({ id: digest, markdown: digest, record: digest }).strict().nullable(),
    min: z.number().positive(),
    max: z.number().positive(),
    rules: z.array(visualRule).max(4),
    metrics: z
      .array(
        z
          .object({
            key: metric,
            target: z.union([z.string().max(64), z.number().finite()]),
            band: z.number().finite().nullable(),
            display: z.string().max(90),
          })
          .strict()
      )
      .max(metric.options.length),
  })
  .strict();
export type Profile = z.infer<typeof profile>;
export const lesson = group
  .extend({
    type: z.literal("lesson"),
    job: digest,
    source: z.enum(["draft", "illustrator"]),
    role: z.enum(["draft", ...objectRole.options]),
    ratio: z.number().finite().min(2.8).max(7),
    length: z.number().int().min(1).max(80),
    width: z.number().min(0).max(1.01),
    height: z.number().min(0).max(1.01),
    tone,
    prior: traitSchema,
    next: traitSchema,
    changes: z.array(change).min(1).max(3),
    decision: verdict,
    reason,
    assisted: z.boolean(),
    pair: comparison.optional(),
  })
  .strict();
export type Lesson = z.infer<typeof lesson>;
export const rowId = z.number().int().min(1).max(10000);
const event = z.discriminatedUnion("type", [
  profile,
  lesson,
  z.object({ type: z.literal("withdraw"), row: rowId }).strict(),
]);
type Event = z.infer<typeof event>;
export type Live = { row: number; time: number; value: Lesson | Profile };
export type History = { head: string; size: number; live: Live[]; identify: (name: string) => string };
const zero = "0".repeat(64);
export const stale = () =>
  new DeskError("기억이나 검토 자료가 바뀌었어요. 기존 파일을 보존했으니 번호를 다시 쓰지 말고 확인해 주세요.");
const sign = (salt: string, fields: unknown[]) =>
  createHmac("sha256", Buffer.from(salt, "hex")).update(JSON.stringify(fields)).digest("hex");
function incorporate(
  active: Map<number, Live>,
  latest: Map<string, number>,
  row: number,
  time: number,
  value: Event
) {
  if (value.type === "withdraw") {
    if (!active.delete(value.row)) throw stale();
    return;
  }
  // Withdrawing a corrected verdict never revives an earlier verdict.
  const id =
    value.type === "guide" ? value.folder : [value.job, value.source, value.category, value.kind].join("/");
  const prior = latest.get(id);
  if (prior && value.type === "guide") throw stale();
  if (prior) active.delete(prior);
  latest.set(id, row);
  active.set(row, { row, time, value });
}
function history(salt: string, live: Live[] = [], size = 0, head = zero): History {
  return {
    head,
    size,
    live,
    identify: (name) =>
      sign(salt, [
        "job",
        name
          .normalize("NFKC")
          .replace(/[\s\p{P}]+/gu, "")
          .toLowerCase(),
      ]),
  };
}
function examine(db: DatabaseSync) {
  const meta = db.prepare("SELECT salt, head, size FROM state WHERE id=1").get();
  if (!meta) throw stale();
  const salt = digest.parse(meta.salt);
  const active = new Map<number, Live>();
  const latest = new Map<string, number>();
  let head = zero,
    size = 0;
  // Bound the snapshot. Some supported Node versions may finalize an inline statement mid-iteration.
  const rows = db.prepare("SELECT id,ts,payload,signature FROM events ORDER BY id LIMIT 10001").all();
  for (const item of rows) {
    if (
      ++size > 10000 ||
      size !== item.id ||
      typeof item.payload !== "string" ||
      item.payload.length > 5000 ||
      typeof item.ts !== "number"
    )
      throw stale();
    head = sign(salt, [modelId, head, size, item.ts, item.payload]);
    if (head !== item.signature) throw stale();
    incorporate(active, latest, size, item.ts, event.parse(JSON.parse(item.payload)));
  }
  if (meta.head !== head || meta.size !== size) throw stale();
  return { data: history(salt, [...active.values()], size, head), salt };
}

// Integrity against accidental edits and stale prompts, not a defense against a local
// administrator who can replace both the data and the per-installation salt.
export class Journal {
  constructor(private readonly root: string) {}
  private file(create: boolean) {
    const dir = join(safeDir(this.root), "Memory");
    if (!lstatSync(dir, { throwIfNoEntry: false })) {
      if (!create) return;
      mkdirSync(dir, { mode: 0o700 });
    }
    const path = join(safeDir(dir), "memory.sqlite");
    for (const suffix of ["-wal", "-shm", "-journal"])
      if (lstatSync(path + suffix, { throwIfNoEntry: false })) throw stale();
    const info = lstatSync(path, { throwIfNoEntry: false });
    if (!info) return create ? { path, fresh: true } : undefined;
    if (!info.isFile() || info.nlink !== 1 || info.size > 64 * 1024 ** 2 || !info.size) throw stale();
    return { path, fresh: false };
  }
  read(): History {
    const file = this.file(false);
    if (!file) return history(randomBytes(32).toString("hex"));
    const db = new DatabaseSync(file.path, { readOnly: true, allowExtension: false });
    try {
      db.exec("PRAGMA trusted_schema=OFF; PRAGMA query_only=ON; BEGIN");
      return examine(db).data;
    } finally {
      db.close();
    }
  }
  append(expected: string, build: (view: History) => Event) {
    const file = this.file(true)!;
    if (file.fresh) {
      if (expected !== zero) throw stale();
      writeFileSync(file.path, "", { flag: "wx", mode: 0o600 });
    }
    const db = new DatabaseSync(file.path, { allowExtension: false });
    try {
      db.exec("PRAGMA trusted_schema=OFF; PRAGMA temp_store=MEMORY; BEGIN IMMEDIATE");
      if (file.fresh) {
        chmodSync(file.path, 0o600);
        db.exec(
          "CREATE TABLE state(id INTEGER PRIMARY KEY,salt TEXT,head TEXT,size INTEGER) STRICT; CREATE TABLE events(id INTEGER PRIMARY KEY,ts INTEGER,payload TEXT,signature TEXT) STRICT;"
        );
        db.prepare("INSERT INTO state VALUES(1,?,?,0)").run(randomBytes(32).toString("hex"), zero);
        db.exec("COMMIT; BEGIN IMMEDIATE");
      }
      const { data, salt } = examine(db);
      if (data.head !== expected || data.size >= 10000) throw stale();
      const value = event.parse(build(data)),
        ts = Date.now(),
        row = data.size + 1;
      const payload = JSON.stringify(value),
        head = sign(salt, [modelId, data.head, row, ts, payload]);
      db.prepare("INSERT INTO events VALUES(?,?,?,?)").run(row, ts, payload, head);
      db.prepare("UPDATE state SET head=?,size=? WHERE id=1").run(head, row);
      if (examine(db).data.head !== head) throw stale();
      db.exec("COMMIT");
      return row;
    } finally {
      db.close();
    }
  }
}
