import { z } from "zod";
import { contrastRatio, hexToRgb } from "#mcp/utils/colors.js";
import { luminanceGrid } from "../reference.js";
import { BriefSchema } from "../brief.js";
import { hash } from "../checkpoint.js";

export const sector = BriefSchema.shape.category;
export const category = z.enum([...sector.options, "unknown"]);
export const kind = z.enum(["wall", "channel", "projecting", "standing", "window", "indoor", "unknown"]);
export const mood = z.enum(["clean", "calm", "premium", "vivid", "friendly", "unknown"]);
export const logo = z.enum(["left", "right", "above", "none", "unknown"]);
export const tint = z.enum(["blue", "teal", "green", "warm", "red", "violet", "neutral"]);
export const tone = z.enum(["light", "dark", "middle"]);
export const shape = z.enum(["wide", "landscape", "square", "portrait"]);
export const type = z.enum(["png", "jpg", "jpeg", "pdf", "ai"]);
export const source = z.enum(["local", "demo"]);
export const labels = {
  category: { dental_clinic: "치과", academy: "학원", hospital: "병원", shop: "매장", unknown: "미분류" },
  kind: {
    wall: "벽면 간판",
    channel: "채널 문자",
    projecting: "돌출 간판",
    standing: "지주 간판",
    window: "유리창",
    indoor: "실내",
    unknown: "종류 미확인",
  },
  mood: {
    clean: "깔끔한",
    calm: "차분한",
    premium: "고급스러운",
    vivid: "선명한",
    friendly: "친근한",
    unknown: "분위기 미확인",
  },
  logo: { left: "왼쪽 로고", right: "오른쪽 로고", above: "위쪽 로고", none: "로고 없음", unknown: "로고 미확인" },
  tone: { light: "밝은 배경", dark: "어두운 배경", middle: "중간 밝기" },
  tint: {
    blue: "파랑·남색",
    teal: "청록",
    green: "초록",
    warm: "주황·노랑",
    red: "빨강·분홍",
    violet: "보라",
    neutral: "무채색",
  },
  shape: { wide: "가로 긴 형", landscape: "가로형", square: "정사각형", portrait: "세로형" },
} as const;
const unit = z.number().min(0).max(1);
const dim = unit.positive();
export const region = z
  .tuple([unit, unit, dim, dim])
  .refine(([x, y, w, h]) => x + w <= 1.00001 && y + h <= 1.00001 && w > 0.03 && h > 0.03);
export type Region = z.infer<typeof region>;
export const color = z.string().regex(/^#[0-9A-F]{6}$/);
export const tags = z
  .array(
    z
      .string()
      .trim()
      .min(1)
      .max(22)
      .regex(/^[가-힣\w ·&-]+$/)
  )
  .max(8);
export const metadata = z
  .object({
    category,
    kind,
    mood,
    logo,
    title: region.nullable(),
    nameLength: z.number().int().min(1).max(60).nullable(),
    tags,
  })
  .strict();
export type Metadata = z.infer<typeof metadata>;
export const review = metadata.extend({ allowLearning: z.boolean(), verified: z.literal(true) }).strict();
export type Review = z.infer<typeof review>;
export const rgb = z.object({ background: color, primary: color, accent: color.nullable() }).strict();
export const digest = z.string().regex(/^[a-f0-9]{64}$/);
// No text, file/layer name, PDF font object id or arbitrary markup may enter a rule.
export const fontId = z
  .string()
  .max(64)
  .regex(/^[A-Za-z0-9][A-Za-z0-9_.-]*$/);
export const titleStyle = z
  .object({
    source: z.enum(["pdf", "illustrator", "draft"]),
    font: fontId.optional(),
    typeRatio: z.number().finite().positive().max(2),
    tracking: z.number().int().min(-1000).max(10000).optional(),
  })
  .strict();
export const measured = z
  .object({
    ratio: z.number().positive(),
    shape,
    width: z.number().positive(),
    height: z.number().positive(),
    unit: z.enum(["px", "pdf-pt", "ai-pt"]),
    titleStyle: titleStyle.optional(),
    grid: z.array(unit).length(64),
    colors: rgb,
    tone,
    tint,
    contrast: z.number().min(1).max(21.01),
    inkFraction: unit,
    box: region.nullable(),
    readablePdfText: z.boolean(),
    validPalette: z.boolean(),
    previewHash: digest,
    inkMask: z.string().length(384).base64().optional(),
  })
  .strict();
export type Measured = z.infer<typeof measured>;
export type Features = { observed: Measured; estimated: Metadata; basis: string[] };
export const round = (n: number) => Math.round(n * 10000) / 10000;
type RGB = [number, number, number];
export function asRgb(hex: string): RGB {
  const { r, g, b } = hexToRgb(hex);
  return [r, g, b];
}
const distance = (a: RGB, b: RGB) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
// A 96 x 24 occupancy mask detects repeated exports even with different PNG/JPEG encodings.
// Use only to avoid inflating rule support. Never collapse or delete reference cards.
const popcount = Array.from({ length: 256 }, (_, i) => i.toString(2).replaceAll("0", "").length);
export function sameExport(a: Measured, b: Measured) {
  if (a.previewHash === b.previewHash) return true;
  if (
    !a.inkMask ||
    !b.inkMask ||
    Math.abs(Math.log(a.ratio / b.ratio)) > 0.005 ||
    !a.validPalette ||
    !b.validPalette
  )
    return false;
  for (const key of ["background", "primary"] as const)
    if (distance(asRgb(a.colors[key]), asRgb(b.colors[key])) > 20) return false;
  const x = Buffer.from(a.inkMask, "base64"),
    y = Buffer.from(b.inkMask, "base64");
  let diff = 0,
    ink = 0;
  for (let i = 0; i < x.length; i++) {
    diff += popcount[x[i]! ^ y[i]!]!;
    ink += popcount[x[i]! | y[i]!]!;
  }
  const small = [a, b].some((o) => o.unit === "px" && o.width <= 640);
  return ink >= 55 && diff / ink <= (small ? 0.12 : 0.06);
}
const code = (a: RGB) =>
  "#" +
  a
    .map((x) => Math.round(x).toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
const luma = ([r, g, b]: RGB) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
export function family(hex: string): z.infer<typeof tint> {
  const [r, g, b] = asRgb(hex),
    v = Math.max(r, g, b),
    range = v - Math.min(r, g, b);
  if (range < 17 || range / v < 0.17) return "neutral";
  const h = (360 + 60 * (v === r ? (g - b) / range : v === g ? 2 + (b - r) / range : 4 + (r - g) / range)) % 360;
  return h < 18 || h >= 325
    ? "red"
    : h < 68
      ? "warm"
      : h < 157
        ? "green"
        : h < 195
          ? "teal"
          : h < 256
            ? "blue"
            : "violet";
}
export function aspect(ratio: number): z.infer<typeof shape> {
  return ratio >= 2.8 ? "wide" : ratio >= 1.22 ? "landscape" : ratio <= 0.82 ? "portrait" : "square";
}
export function classify(hint: string): Pick<Metadata, "category" | "kind" | "tags"> {
  const s = hint.normalize("NFC").toLowerCase();
  const groups = [
    ["dental_clinic", /치과|덴탈|dental|치아교정/],
    ["academy", /학원|공부방|교습소|어학원|아카데미|academy|태권도|입시/],
    ["hospital", /병원|의원|내과|피부과|의료원|이비인후과|정형외과|클리닉|한의원|안과|hospital|clinic/],
    [
      "shop",
      /부동산|식당|미용실|헤어|카페|커피|베이커리|문구|마트|편의점|세탁|음식점|매장|상점|공인중개사|약국|shop|cafe/,
    ],
  ] as const;
  const kinds = [
    ["channel", /채널|채널문자|입체문자/],
    ["projecting", /돌출/],
    ["standing", /지주|입간판/],
    ["window", /시트|썬팅|유리창/],
    ["indoor", /실내|인포/],
    ["wall", /벽면|후렉스|플렉스|전면/],
  ] as const;
  const tagList = [
    "소아",
    "교정",
    "영어",
    "수학",
    "입시",
    "태권도",
    "미술",
    "피아노",
    "부동산",
    "카페",
    "약국",
    "음식점",
    "미용실",
    "안과",
    "내과",
    "LED",
  ];
  return {
    category: groups.find(([, pattern]) => pattern.test(s))?.[0] ?? "unknown",
    kind: kinds.find(([, pattern]) => pattern.test(s))?.[0] ?? "unknown",
    tags: tagList.filter((tag) => s.includes(tag.toLowerCase())).slice(0, 8),
  };
}

type PixelBuffer = Uint8Array | Uint8ClampedArray;
export function analyzePixels(
  width: number,
  height: number,
  data: PixelBuffer,
  size: { width: number; height: number; unit: "px" | "pdf-pt" },
  path: string,
  pdfText = ""
): Features {
  if (width < 12 || height < 12 || width * height > 2_000_000 || data.length !== 4 * width * height)
    throw Error("분석용 이미지 크기 오류");
  const bins = new Map<
    number,
    { count: number; border: number; interior: number; sum: RGB; r: number; g: number; b: number }
  >();
  function at(i: number): RGB {
    return [data[i]!, data[i + 1]!, data[i + 2]!];
  }
  function bin(i: number) {
    return (data[i]! >> 4) * 256 + (data[i + 1]! >> 4) * 16 + (data[i + 2]! >> 4);
  }
  const band = Math.max(1, Math.round(Math.min(width, height) * 0.04));
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = 4 * (x + y * width);
      const [r, g, b] = at(i);
      const key = bin(i);
      const n = bins.get(key) ?? { count: 0, border: 0, interior: 0, sum: [0, 0, 0] as RGB, r: 0, g: 0, b: 0 };
      // Anti-aliased letter edges can outnumber a real accent in a small preview.
      // Count the interior of each colour bin after one cross-shaped erosion.
      if (
        x > 0 &&
        x + 1 < width &&
        y > 0 &&
        y + 1 < height &&
        bin(i - 4) === key &&
        bin(i + 4) === key &&
        bin(i - 4 * width) === key &&
        bin(i + 4 * width) === key
      ) {
        n.interior++;
        n.sum[0] += r;
        n.sum[1] += g;
        n.sum[2] += b;
      }
      n.count++;
      n.r += r;
      n.g += g;
      n.b += b;
      if (x < band || y < band || x >= width - band || y >= height - band) n.border++;
      bins.set(key, n);
    }
  const palette = [...bins.values()]
    .map((v) => ({ ...v, c: [v.r / v.count, v.g / v.count, v.b / v.count] as RGB }))
    .sort((a, b) => b.count - a.count);
  const bg = palette.reduce((best, current) => (current.border > best.border ? current : best));
  const fg = palette.find((p) => distance(p.c, bg.c) > 64);
  const background = code(bg.c);
  let accent: string | null = null,
    best = 0;
  if (fg)
    for (const { count, interior, sum } of palette) {
      if (interior <= best || count < 0.004 * width * height) continue;
      const c = sum.map((channel) => channel / interior) as RGB;
      if (distance(c, bg.c) <= 64 || distance(c, fg.c) <= 62 || contrastRatio(code(c), background) < 2) continue;
      accent = code(c);
      best = interior;
    }
  const colors = { background, primary: code(fg?.c ?? bg.c), accent };
  const contrast = round(contrastRatio(colors.background, colors.primary));
  const rows = Array<number>(height).fill(0),
    cols = Array<number>(width).fill(0);
  let ink = 0;
  const visible = (x: number, y: number) => distance(at(4 * (x + y * width)), bg.c) > 76;
  const hits = new Uint32Array(96 * 24),
    cells = new Uint32Array(96 * 24);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const pos = 96 * Math.floor((24 * y) / height) + Math.floor((96 * x) / width);
      cells[pos]!++;
      if (visible(x, y)) {
        rows[y]!++;
        cols[x]!++;
        ink++;
        hits[pos]!++;
      }
    }
  const mask = Buffer.alloc(288);
  for (let i = 0; i < hits.length; i++) if (hits[i]! * 2 > cells[i]!) mask[i >> 3]! |= 1 << i % 8;
  function runs(values: number[], min: number, gap: number) {
    const ranges: { start: number; end: number; sum: number }[] = [];
    for (let i = 0; i < values.length; i++) {
      const n = values[i]!;
      if (n < min) continue;
      const last = ranges.at(-1);
      if (last && i - last.end <= gap) {
        last.end = i + 1;
        last.sum += n;
      } else ranges.push({ start: i, end: i + 1, sum: n });
    }
    return ranges;
  }
  const rowRuns = runs(rows, Math.max(2, width * 0.009), height * 0.03),
    colRuns = runs(cols, Math.max(2, height * 0.025), width * 0.009);
  const makeBox = (l: number, t: number, r: number, b: number): Region | null => {
    const v = region.safeParse([l / width, t / height, (r - l) / width, (b - t) / height]);
    return v.success ? v.data : null;
  };
  const box =
    rowRuns[0] && colRuns[0]
      ? makeBox(colRuns[0].start, rowRuns[0].start, colRuns.at(-1)!.end, rowRuns.at(-1)!.end)
      : null;
  let suggested: Region | null = null,
    mark: Metadata["logo"] = "unknown";
  const dominant = rowRuns.sort((a, b) => b.sum - a.sum)[0];
  if (dominant && box && box[2] < 0.98 && ink / (width * height) < 0.58) {
    const columns = Array<number>(width).fill(0);
    for (let y = dominant.start; y < dominant.end; y++)
      for (let x = 0; x < width; x++) if (visible(x, y)) columns[x]!++;
    let blocks = runs(columns, Math.max(1, height * 0.02), width * 0.01);
    const left = blocks[0],
      right = blocks.at(-1);
    if (left && right && blocks.length >= 2) {
      const max = Math.min(0.275 * width, height * 0.82);
      if (
        left.end - left.start < max &&
        blocks[1]!.start - left.end > Math.max(width * 0.022, height * 0.09) &&
        right.end - blocks[1]!.start > 2 * (left.end - left.start)
      ) {
        mark = "left";
        blocks = blocks.slice(1);
      } else if (
        right.end - right.start < max &&
        right.start - blocks.at(-2)!.end > Math.max(width * 0.022, height * 0.09) &&
        blocks.at(-2)!.end - left.start > 2 * (right.end - right.start)
      ) {
        mark = "right";
        blocks = blocks.slice(0, -1);
      }
      const l = blocks[0]!.start,
        r = blocks.at(-1)!.end;
      let y0 = height,
        y1 = 0;
      for (let y = dominant.start; y < dominant.end; y++)
        for (let x = l; x < r; x++)
          if (visible(x, y)) {
            y0 = Math.min(y0, y);
            y1 = Math.max(y1, y + 1);
          }
      if (r - l > width * 0.26 && y1 > y0) suggested = makeBox(l, y0, r, y1);
    }
  }
  const brightness = luma(bg.c);
  const ratio = size.width / size.height;
  const fixed = measured.parse({
    ...size,
    ratio,
    shape: aspect(ratio),
    colors,
    grid: luminanceGrid(width, height, data),
    inkFraction: round(ink / (width * height)),
    box,
    contrast,
    tone: brightness > 180 ? "light" : brightness < 92 ? "dark" : "middle",
    tint: family(colors.primary),
    validPalette:
      !!fg && !!box && contrast >= 4.5 && ink / (width * height) < 0.58 && bg.count > width * height * 0.18,
    readablePdfText: !!pdfText.trim(),
    previewHash: hash(Buffer.from(data)),
    inkMask: mask.toString("base64"),
  });
  const hints = classify(path + " " + pdfText);
  const pathCategories = path
    .split(/[/\\]/)
    .map((part) => classify(part).category)
    .filter((c) => c !== "unknown");
  const pdfCategory = classify(pdfText).category;
  const categories = new Set(pathCategories);
  const basis = ["pixels"];
  if (pathCategories.length) basis.push("filename");
  if (pdfCategory !== "unknown") {
    basis.push("pdf-text");
    categories.add(pdfCategory);
  }
  if (categories.size > 1) {
    hints.category = "unknown";
    basis.push("conflicting");
  }
  const distinct = palette.filter((p) => p.count > width * height * 0.015).length;
  const estimated = metadata.parse({
    ...hints,
    mood: !fixed.validPalette
      ? "unknown"
      : distinct <= 4 && fixed.tone === "light"
        ? "clean"
        : fixed.tone === "dark"
          ? "calm"
          : distinct > 5
            ? "vivid"
            : "unknown",
    title: suggested,
    nameLength: null,
    logo: mark,
  });
  return {
    observed: fixed,
    estimated,
    basis,
  };
}

export type Embedding = { revision: number; bytes: Buffer };
export type Board = Features & { page: number; preview: Buffer; embedding?: Embedding };
// Treat an unavailable, corrupt, differently sized or differently versioned vector as missing.
// Use normalized distance so this works for both Vision revisions without mixing them.
export function featureDistance(a: Embedding, b: Embedding) {
  if (
    a.revision !== b.revision ||
    a.bytes.length !== b.bytes.length ||
    a.bytes.length > 16384 ||
    a.bytes.length % 4
  )
    return null;
  let sqA = 0,
    sqB = 0,
    dot = 0;
  for (let i = 0; i < a.bytes.length; i += 4) {
    const x = a.bytes.readFloatLE(i),
      y = b.bytes.readFloatLE(i);
    sqA += x * x;
    sqB += y * y;
    dot += x * y;
  }
  const cosine = dot / Math.sqrt(sqA * sqB);
  if (!Number.isFinite(cosine)) return null;
  return Math.sqrt(Math.max(0, 1 - Math.max(0, cosine)));
}
