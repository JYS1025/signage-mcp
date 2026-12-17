import { DatabaseSync } from "node:sqlite";
import { lstatSync } from "node:fs";
import { join, resolve } from "node:path";
import { z } from "zod";
import { PNG } from "pngjs";
import { type Brief, parseKorean, example } from "./brief.js";
import { fresh, hash, put, readLocal, safeDir, verify } from "./checkpoint.js";
import { InspectionSchema } from "./render.js";
import { proposeSkillDrafts } from "./skills.js";

const number = z.number().finite();
const dim = number.positive();
const bounds = z.tuple([number, number, dim, dim]);
const color = z
  .object({
    type: z.enum(["rgb", "cmyk", "spot", "gray", "gradient", "pattern"]),
    hex: z
      .string()
      .regex(/^#[\dA-Fa-f]{6}$/)
      .optional(),
  })
  .passthrough();
const category = z.enum(["dental_clinic", "academy", "hospital", "unknown"]);
const snapshot = z.object({
  id: z.string().regex(/^[a-z0-9_-]+$/),
  provenance: z.enum(["fixture", "local-fontkit", "illustrator"]),
  originalArtworkSha256: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .optional(),
  category: category.optional(),
  artboardPt: z.tuple([dim, dim]),
  workingScale: dim.max(1).nullable(),
  declaredCount: z.number().int().nonnegative(),
  truncated: z.literal(false),
  layers: z.array(z.unknown()),
});
const layer = z.object({
  name: z.string(),
  layers: z.array(z.unknown()).default([]),
  items: z.array(z.unknown()).default([]),
});
const node = z.object({
  name: z.string(),
  type: z.string(),
  contents: z.string().optional(),
  font: z.string().optional(),
  fontSize: dim.optional(),
  tracking: number.optional(),
  bounds: bounds.optional(),
  fill: color.nullish(),
  runs: z
    .array(
      z.object({
        offset: number.int().nonnegative(),
        length: number.int().positive(),
        attributes: z
          .object({ font: z.string(), size: dim, tracking: number, fill: color.nullish() })
          .passthrough(),
      })
    )
    .optional(),
  uuid: z.string().optional(),
  children: z.array(z.unknown()).default([]),
});

const visualSchema = z.array(number.min(0).max(1)).length(64);
export function extract(raw: unknown, visual?: number[]) {
  const a = snapshot.parse(raw);
  if (visual) visualSchema.parse(visual);
  const [w, h] = a.artboardPt;
  const elements = [];
  type Work = { value: unknown; kind: "layer" | "item"; path: string[] };
  const stack = a.layers.map<Work>((value) => ({ value, kind: "layer", path: [] })).reverse();
  let visited = 0;
  while (stack.length) {
    const { value, kind, path } = stack.pop()!;
    if (++visited > 100000 || path.length > 128) throw Error("큰 문서 처리 한도 초과 · 불완전한 색인 차단");
    if (kind === "layer") {
      const l = layer.parse(value);
      const p = [...path, l.name];
      for (const child of l.layers.reverse()) stack.push({ kind: "layer", value: child, path: p });
      for (const item of l.items.reverse()) stack.push({ kind: "item", value: item, path: p });
    } else {
      const { children, ...item } = node.parse(value);
      const r = item.bounds;
      const normalizedBounds = r ? [r[0] / w, r[1] / h, r[2] / w, r[3] / h] : undefined;
      elements.push({ ...item, path, normalizedBounds });
      for (const child of children.reverse())
        stack.push({ kind: "item", value: child, path: [...path, item.name] });
    }
  }
  if (elements.length !== a.declaredCount) throw Error("선언한 객체 수와 검사 결과가 다릅니다.");
  const texts = elements.filter((e) => e.type === "TextFrame" && !!e.contents);
  const title = texts
    .filter((e) => !/^0[\d-]{8,}$/.test(e.contents!))
    .sort((x, y) => (y.fontSize ?? 0) - (x.fontSize ?? 0))[0];
  const inferred = category.parse(
    !title
      ? "unknown"
      : /치과/.test(title.contents!)
        ? "dental_clinic"
        : /학원/.test(title.contents!)
          ? "academy"
          : /(병원|의원)/.test(title.contents!)
            ? "hospital"
            : "unknown"
  );
  const roles = elements.map((e, index) => ({
    index,
    role:
      e === title
        ? "business_name"
        : e.contents && /^0[\d-]{8,}$/.test(e.contents)
          ? "phone"
          : /심볼|로고|logo/i.test(e.name)
            ? "logo"
            : /background|배경/i.test(e.name)
              ? "background"
              : "unknown",
  }));
  return {
    id: a.id,
    provenance: a.provenance,
    originalArtworkSha256: a.originalArtworkSha256,
    category: a.category ?? inferred,
    categoryBasis: a.category ? "declared" : "heuristic",
    observed: {
      artboardPt: [w, h],
      aspect: w / h,
      workingScale: a.workingScale,
      physicalMm: a.workingScale ? [w, h].map((v) => (v * 25.4) / 72 / a.workingScale!) : null,
      elements,
      textFrames: texts.length,
      colors: elements.flatMap((e) => (e.fill ? [e.fill] : [])),
      visual,
    },
    estimated: {
      roles,
      nameLength: title ? [...title.contents!].length : null,
      hasLogo: roles.some((r) => r.role === "logo"),
    },
    review: !texts.length ? "no-readable-text" : "unreviewed",
    eligibleForStyleLearning: false,
  };
}
export type Reference = ReturnType<typeof extract>;

const inventory = z.object({
  summary: z.object({
    items: number.int().nonnegative(),
    layers: number.int().nonnegative(),
    declared: number.int().nonnegative(),
    pages: number.int().nonnegative(),
    errors: z.array(z.unknown()).max(0),
    truncated: z.literal(false),
  }),
  pages: z.array(
    z.array(
      z.object({
        id: z.string().min(1),
        parent: z.string().nullable(),
        kind: z.enum(["layer", "item"]),
        name: z.string(),
        item: z
          .object({
            uuid: z.string().min(1),
            type: z.string(),
            bounds: z
              .object({
                x: number,
                y: number,
                width: number,
                height: number,
              })
              .optional(),
          })
          .passthrough()
          .optional(),
      })
    )
  ),
});

// Recover the structure emitted by Sign.inventory. Preserve group ancestry and mixed type runs.
export function hierarchy(raw: unknown) {
  const { summary, pages } = inventory.parse(raw);
  type Entry = { name: string; kind: "layer" | "item"; layers: Entry[]; items: Entry[]; children: Entry[] };
  const roots: Entry[] = [],
    byId = new Map<string, Entry>(),
    seen = new Set<string>();
  let count = 0,
    layers = 0;
  for (const page of pages)
    for (const row of page) {
      const parent = row.parent ? byId.get(row.parent) : null;
      if (byId.has(row.id) || (row.parent !== null && !parent)) throw Error("레퍼런스 계층 연결 오류");
      const item = row.item;
      const b = item?.bounds;
      const entry: Entry = {
        ...item,
        name: row.name,
        kind: row.kind,
        layers: [],
        items: [],
        children: [],
        ...(!b ? {} : { bounds: b.width > 0 && b.height > 0 ? [b.x, b.y, b.width, b.height] : undefined }),
      };
      if (row.kind === "layer") {
        if (item || parent?.kind === "item") throw Error("잘못된 레이어 연결");
        (parent ? parent.layers : roots).push(entry);
        layers++;
      } else {
        if (!parent || !item || seen.has(item.uuid)) throw Error("누락된 부모 또는 중복 객체");
        seen.add(item.uuid);
        (parent.kind === "layer" ? parent.items : parent.children).push(entry);
        count++;
      }
      byId.set(row.id, entry);
    }
  if (
    layers !== summary.layers ||
    count !== summary.items ||
    count !== summary.declared ||
    pages.length !== summary.pages
  )
    throw Error("계층 검사 집계 불일치");
  return roots;
}

// A coarse, local 16 × 4 luminance grid. It measures layout similarity, not semantic embeddings.
export function signature(png: Buffer) {
  if (
    png.length < 24 ||
    Math.abs(png.readUInt32BE(16) - 400) > 1 ||
    png.readUInt32BE(20) > 400 ||
    png.readUInt32BE(20) < 4
  )
    throw Error("400px 미리보기가 필요합니다.");
  const { width, height, data } = PNG.sync.read(png);
  return luminanceGrid(width, height, data);
}

export function luminanceGrid(width: number, height: number, data: Uint8Array | Uint8ClampedArray) {
  if (width < 1 || height < 1 || data.length !== width * height * 4) throw Error("픽셀 버퍼 오류");
  const sums = Array<number>(64).fill(0),
    counts = Array<number>(64).fill(0);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const cell = Math.floor((x * 16) / width) + 16 * Math.floor((y * 4) / height);
      const i = (y * width + x) * 4;
      const alpha = data[i + 3]! / 255;
      sums[cell] =
        sums[cell]! +
        ((0.2126 * data[i]! + 0.7152 * data[i + 1]! + 0.0722 * data[i + 2]!) / 255) * alpha +
        (1 - alpha);
      counts[cell] = counts[cell]! + 1;
    }
  return sums.map((sum, i) => Math.round((sum / Math.max(1, counts[i]!)) * 10000) / 10000);
}

export function fromProof(path: string) {
  const dir = resolve(path);
  const record = verify(dir);
  const doc = InspectionSchema.parse(JSON.parse(readLocal(join(dir, "inspection.json")).toString("utf8")));
  const size = JSON.parse(readLocal(join(dir, "dimensions.json")).toString("utf8"));
  const tree =
    doc.source === "illustrator"
      ? JSON.parse(readLocal(join(dir, "native.json")).toString("utf8")).versions[0].inventory
      : undefined;
  const layers = tree
    ? hierarchy(tree)
    : doc.layers.map((name) => ({
        name,
        items: doc.items
          .filter((i) => i.layer === name)
          .map((i) => ({
            ...i,
            bounds: [i.bounds.x, i.bounds.y, i.bounds.width, i.bounds.height],
            fill: { type: "rgb", hex: i.fill.hex },
          })),
      }));
  return extract(
    {
      id: "proof-" + record.sha256.slice(0, 12),
      provenance: doc.source,
      artboardPt: [doc.widthPt, doc.heightPt],
      workingScale: size.workingScale,
      truncated: doc.truncated,
      declaredCount: tree ? tree.summary.declared : doc.items.length,
      layers,
    },
    signature(readLocal(join(dir, "preview-400.png")))
  );
}

function rank(r: Reference, b: Brief, visual?: number[]) {
  const score = {
    category: r.category === b.category ? 40 : 0,
    aspect: Math.round(
      25 * Math.exp(-2 * Math.abs(Math.log(r.observed.aspect / (b.productionWidthMm / b.productionHeightMm))))
    ),
    text: r.estimated.nameLength
      ? Math.max(0, 10 - 2 * Math.abs(r.estimated.nameLength - b.businessName.length))
      : 0,
    logo: r.estimated.hasLogo ? 5 : 0,
    palette: r.observed.colors.some((c) => c.hex?.toUpperCase() === b.primary) ? 5 : 0,
    liveText: r.observed.textFrames ? 5 : 0,
    visual:
      visual && r.observed.visual
        ? Math.round(
            10 * (1 - visual.reduce((v, n, i) => v + Math.abs(n - r.observed.visual![i]!), 0) / visual.length)
          )
        : null,
  };
  return {
    id: r.id,
    source: r.provenance,
    score: Object.values(score).reduce<number>((x, n) => x + (n ?? 0), 0),
    components: score,
  };
}

export function buildIndex(data: Reference[], q: Brief, parent?: string, visual?: number[]) {
  const dir = fresh("reference-index", parent);
  const db = new DatabaseSync(join(dir, "references.sqlite"));
  try {
    db.exec(
      "CREATE TABLE reference (id TEXT PRIMARY KEY, digest TEXT NOT NULL, category TEXT NOT NULL, data TEXT NOT NULL) STRICT"
    );
    const insert = db.prepare("INSERT INTO reference VALUES (?, ?, ?, ?)");
    db.exec("BEGIN");
    for (const r of data) {
      const json = JSON.stringify(r);
      insert.run(r.id, hash(json), r.category, json);
    }
    db.exec("COMMIT");
  } finally {
    db.close();
  }
  const report = searchIndex(dir, q, visual);
  put(dir, "retrieval.json", report);
  return { dir, ...report };
}

export function searchIndex(input: string, q: Brief, visual?: number[]) {
  if (visual) visualSchema.parse(visual);
  const file = join(safeDir(input), "references.sqlite");
  if (!lstatSync(file).isFile()) throw Error("로컬 색인 파일이 필요합니다.");
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    db.exec("PRAGMA trusted_schema = OFF");
    const records = db
      .prepare("SELECT id, digest, data FROM reference")
      .all()
      .map((row) => {
        const json = String(row.data);
        if (hash(json) !== row.digest) throw Error("레퍼런스 해시 불일치");
        const data = JSON.parse(json) as Reference;
        if (data.id !== row.id || data.eligibleForStyleLearning !== false)
          throw Error("검토 대기 레코드가 아닙니다.");
        return data;
      });
    const matches = records
      .map((r) => rank(r, q, visual))
      .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
    const candidates = proposeSkillDrafts(records.map((reference) => ({ reference })));
    return {
      matches,
      recordCount: records.length,
      candidateReview: candidates,
      styleRules: [],
      reviewRequired: true,
      automaticApplication: false,
    };
  } finally {
    db.close();
  }
}

export function fixturesIndex(proofPath?: string, parent?: string) {
  const fixtures = JSON.parse(readLocal(resolve("fixtures/references.json")).toString("utf8")) as unknown[];
  const data = fixtures.map((row) => extract(row));
  if (proofPath) data.push(fromProof(proofPath));
  return buildIndex(data, parseKorean(example), parent);
}
