import { DatabaseSync } from "node:sqlite";
import { basename, join } from "node:path";
import { chmodSync, existsSync, lstatSync, mkdirSync } from "node:fs";
import { z } from "zod";
import { hash, safeDir } from "../checkpoint.js";
import { DeskError } from "../errors.js";
import { type Fields } from "../form.js";
import {
  category,
  shape,
  tint,
  tone,
  kind,
  mood,
  logo,
  source,
  review,
  measured,
  digest,
  metadata,
  type,
  labels,
  round,
  family,
  type Metadata,
  type Review,
  type Board,
  featureDistance,
  type Embedding,
} from "./features.js";

export const itemId = z.string().regex(/^(?:local|demo)-[a-f0-9]{64}-\d{1,2}$/);
const entrySchema = z
  .object({
    id: itemId,
    source,
    sha: digest,
    page: z.number().int().min(1).max(24),
    file: z.string().min(1).max(1024),
    format: type,
    observed: measured,
    estimated: metadata,
    basis: z.array(z.string()).max(8),
    review: review.nullable(),
  })
  .strict();
export type Entry = z.infer<typeof entrySchema>;
export const filters = z
  .object({
    source: source.optional(),
    category: category.optional(),
    shape: shape.optional(),
    tint: tint.optional(),
    tone: tone.optional(),
    kind: kind.optional(),
    mood: mood.optional(),
    logo: logo.optional(),
    format: type.optional(),
    state: z.enum(["reviewed", "pending", "learning"]).optional(),
    query: z.string().max(80).optional(),
    page: z.number().int().min(0).max(99999).default(0),
    take: z.number().int().min(1).max(36).default(18),
  })
  .strict();
type Search = z.infer<typeof filters>;
export function attributes(e: Entry) {
  return e.review ?? e.estimated;
}
function matches(e: Entry, f: Search) {
  const m = attributes(e),
    o = e.observed;
  if ((f.source && e.source !== f.source) || (f.format && e.format !== f.format)) return false;
  for (const key of ["category", "kind", "mood", "logo"] as const) if (f[key] && m[key] !== f[key]) return false;
  for (const key of ["shape", "tint", "tone"] as const) if (f[key] && o[key] !== f[key]) return false;
  if (
    (f.state === "pending" && e.review) ||
    (f.state === "reviewed" && !e.review) ||
    (f.state === "learning" && !e.review?.allowLearning)
  )
    return false;
  if (!f.query?.trim()) return true;
  const haystack = [
    e.file,
    labels.category[m.category],
    ...m.tags,
    labels.kind[m.kind],
    labels.mood[m.mood],
    labels.logo[m.logo],
    labels.tone[o.tone],
    labels.tint[o.tint],
    labels.shape[o.shape],
    o.colors.background,
    o.colors.primary,
    o.colors.accent,
  ]
    .join(" ")
    .normalize("NFC")
    .toLowerCase();
  return f.query
    .normalize("NFC")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((q) => haystack.includes(q));
}
export const dataURL = (image: Buffer) => "data:image/png;base64," + image.toString("base64");
const invalid = () =>
  new DeskError("자료의 저장 기록이 맞지 않습니다. 원본을 보존하고 해당 자료를 확인해 주세요.");
function unpack(row: Record<string, unknown>) {
  const json = String(row.json);
  if (hash(json) !== row.checksum) throw invalid();
  const entry = entrySchema.parse(JSON.parse(json));
  if (entry.id !== row.id || entry.id !== entry.source + "-" + entry.sha + "-" + entry.page) throw invalid();
  return entry;
}
export type Source = z.infer<typeof source>;
export type Format = z.infer<typeof type>;

export class Catalog {
  readonly db: DatabaseSync;
  private readonly directory?: string;
  get root() {
    if (!this.directory) throw invalid();
    return this.directory;
  }
  constructor(path: string | null) {
    if (path === null) {
      // The chat example library cannot resolve a user directory or persist a skill.
      this.db = new DatabaseSync(":memory:");
    } else {
      mkdirSync(path, { recursive: true, mode: 0o700 });
      this.directory = safeDir(path);
      const file = join(this.root, "library.sqlite");
      if (existsSync(file) && !lstatSync(file).isFile()) throw invalid();
      this.db = new DatabaseSync(file);
      chmodSync(file, 0o600);
    }
    this.db.exec(`PRAGMA trusted_schema=OFF;
      PRAGMA busy_timeout=5000;
      PRAGMA foreign_keys=ON;
      PRAGMA secure_delete=ON;
      CREATE TABLE IF NOT EXISTS artwork (
        id TEXT PRIMARY KEY, json TEXT NOT NULL, checksum TEXT NOT NULL, preview BLOB NOT NULL, imagehash TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS embeddings (
        id TEXT PRIMARY KEY REFERENCES artwork(id) ON DELETE CASCADE,
        revision INTEGER NOT NULL, vector BLOB NOT NULL, checksum TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS batches (
        id TEXT PRIMARY KEY, created INTEGER NOT NULL, root TEXT NOT NULL, json TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS changes (
        seq INTEGER PRIMARY KEY, id TEXT NOT NULL, created INTEGER NOT NULL, event TEXT NOT NULL, checksum TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS skills (
        id TEXT PRIMARY KEY, created INTEGER NOT NULL, scope TEXT NOT NULL, json TEXT NOT NULL, checksum TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('active','retired'))
      ) STRICT;`);
  }
  close() {
    this.db.close();
  }
  transaction<T>(fn: () => T) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const value = fn();
      this.db.exec("COMMIT");
      return value;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  hasFile(origin: Source, sha: string) {
    return !!this.db
      .prepare("SELECT id FROM artwork WHERE id GLOB ? LIMIT 1")
      .get(origin + "-" + digest.parse(sha) + "-*");
  }
  add(origin: Source, file: string, format: Format, sha: string, boards: Board[], demo?: Review) {
    const insert = this.db.prepare("INSERT INTO artwork VALUES(?,?,?,?,?)");
    if (!boards.length || boards.length > 24 || (origin === "local" && (demo || !this.directory))) throw invalid();
    // Local review may retain just the single approved board, with its actual page number.
    let index =
      origin === "local" && boards.length === 1 && (format === "ai" || format === "pdf") ? boards[0]!.page : 1;
    for (const b of boards) {
      if (b.page !== index++) throw invalid();
      const record = entrySchema.parse({
        id: origin + "-" + sha + "-" + b.page,
        sha,
        source: origin,
        page: b.page,
        file: basename(file).normalize("NFC"),
        format,
        observed: b.observed,
        estimated: b.estimated,
        basis: b.basis,
        review: demo ?? null,
      });
      const json = JSON.stringify(record);
      insert.run(record.id, json, hash(json), b.preview, hash(b.preview));
      if (b.embedding) {
        const { revision, bytes } = b.embedding;
        this.db.prepare("INSERT INTO embeddings VALUES(?,?,?,?)").run(record.id, revision, bytes, hash(bytes));
      }
    }
  }
  logBatch(id: string, root: string, report: unknown) {
    this.db.prepare("INSERT INTO batches VALUES(?,?,?,?)").run(id, Date.now(), root, JSON.stringify(report));
  }
  batches() {
    return this.db
      .prepare("SELECT id,created,root,json FROM batches ORDER BY created DESC LIMIT 10")
      .all()
      .map((r) => ({
        id: r.id,
        date: r.created,
        name: basename(String(r.root)),
        report: JSON.parse(String(r.json)) as unknown,
      }));
  }
  rootOf(id: string) {
    const folder = this.db.prepare("SELECT root FROM batches WHERE id=?").get(z.string().uuid().parse(id));
    if (!folder || typeof folder.root !== "string") throw invalid();
    return folder.root;
  }
  forgetBatch(id: string) {
    this.db.prepare("DELETE FROM batches WHERE id=?").run(z.string().uuid().parse(id));
  }
  forgetFile(id: string) {
    const { entry } = this.find(id);
    if (entry.source !== "local") throw new DeskError("내 자료에서 등록한 파일만 제외할 수 있습니다.");
    // Page IDs have a closed grammar. Never dereference a customer path for deletion.
    const prefix = "local-" + entry.sha + "-*";
    return this.transaction(() => {
      this.db.prepare("DELETE FROM changes WHERE id GLOB ?").run(prefix);
      const result = this.db.prepare("DELETE FROM artwork WHERE id GLOB ?").run(prefix);
      return { removed: Number(result.changes) };
    });
  }
  find(id: string) {
    const row = this.db
      .prepare("SELECT id,json,checksum,preview,imagehash FROM artwork WHERE id=?")
      .get(itemId.parse(id));
    if (!row || !(row.preview instanceof Uint8Array) || row.preview.byteLength > 4 * 1024 * 1024) throw invalid();
    const preview = Buffer.from(row.preview);
    if (hash(preview) !== row.imagehash) throw invalid();
    return { entry: unpack(row), preview };
  }
  entries() {
    return this.db.prepare("SELECT id,json,checksum FROM artwork ORDER BY rowid DESC").all().map(unpack);
  }
  page(raw: unknown, similar?: { form: Fields; grid: number[]; embedding?: Embedding }, preferPersonal = false) {
    const f = filters.parse(raw);
    const all = this.entries();
    const local = all.filter((e) => e.source === "local");
    // Only the initial recommendation view defaults to the user's work. Keep later filter changes explicit.
    if (similar && preferPersonal && local.length && !f.source) f.source = "local";
    const filtered = all.filter((e) => matches(e, f));
    const select = this.db.prepare(
      "SELECT revision, vector, checksum FROM embeddings WHERE id=? AND revision=? AND length(vector)=?"
    );
    const distance = (id: string, v?: Embedding) => {
      if (!v) return null;
      const row = select.get(id, v.revision, v.bytes.length);
      if (!(row?.vector instanceof Uint8Array)) return null;
      const bytes = Buffer.from(row.vector);
      if (hash(bytes) !== row.checksum) return null;
      return featureDistance(v, { revision: v.revision, bytes });
    };
    const records = filtered.map((e) => ({
      entry: e,
      match: similar ? similarity(e, similar.form, similar.grid, distance(e.id, similar.embedding)) : undefined,
    }));
    if (similar) records.sort((a, b) => b.match!.score - a.match!.score || a.entry.id.localeCompare(b.entry.id));
    const items = records.slice(f.page * f.take, (f.page + 1) * f.take).map(({ entry, match }) => ({
      ...entry,
      image: dataURL(this.find(entry.id).preview),
      match,
    }));
    return {
      items,
      effectiveSource: f.source,
      total: all.length,
      filtered: filtered.length,
      local: local.length,
      pending: local.filter((e) => !e.review).length,
      approved: local.filter((e) => e.review?.allowLearning).length,
      labels,
      batches: this.batches(),
    };
  }
  revise(id: string, raw: unknown) {
    const entry = this.find(id).entry;
    if (entry.source !== "local") throw new DeskError("연습 자료는 실제 작업 규칙에 포함되지 않습니다.");
    const approval = review.parse(raw);
    if (
      approval.allowLearning &&
      (approval.category === "unknown" ||
        !approval.title ||
        entry.observed.ratio < 2.8 ||
        entry.observed.ratio > 7)
    )
      throw new DeskError("스킬에 쓰려면 가로형 자료의 업종과 상호 영역을 확인해 주세요.");
    entry.review = approval;
    const json = JSON.stringify(entrySchema.parse(entry));
    return this.transaction(() => {
      this.db.prepare("UPDATE artwork SET json=?,checksum=? WHERE id=?").run(json, hash(json), id);
      this.db
        .prepare("INSERT INTO changes(id,created,event,checksum) VALUES(?,?,?,?)")
        .run(id, Date.now(), approval.allowLearning ? "consent" : "review", hash(json));
      return entry;
    });
  }
  // Suggestions never overwrite measured values, human-reviewed fields or learning consent.
  proposal(id: string, m: Metadata) {
    const e = this.find(id).entry;
    return { id: e.id, proposed: metadata.parse(m), needsReview: true };
  }
}

export function similarity(e: Entry, b: Fields, grid: number[], distance: number | null = null) {
  const a = attributes(e),
    obs = e.observed,
    ratio = b.productionWidthMm / b.productionHeightMm;
  const delta = Math.abs(Math.log(ratio / obs.ratio));
  const gridDiff = grid.reduce((t, v, i) => t + Math.abs(v - obs.grid[i]!), 0) / grid.length;
  const gridFit = Math.max(0, 1 - 2 * gridDiff);
  const parts = {
    category: b.category === a.category ? 34 : 0,
    aspect: Math.round(22 * Math.exp(-3 * delta)),
    tint: obs.colors.primary === b.primary ? 12 : obs.tint === family(b.primary) ? 8 : 0,
    background: obs.colors.background === b.background ? 6 : 0,
    logo: a.logo === "left" ? 5 : 0,
    nameLength: a.nameLength === null ? 0 : Math.max(0, 5 - Math.abs(b.businessName.length - a.nameLength)),
    visual: Math.round(distance === null ? 13 * gridFit : 5 * gridFit + 8 * (1 - distance)),
    review: e.review ? 3 : 0,
  };
  return {
    score: Object.values(parts).reduce((x, y) => x + y, 0),
    parts,
    visualDistance: round(gridDiff),
    featureDistance: distance === null ? null : round(distance),
  };
}
