import { z } from "zod";
import { fontId, round, titleStyle, type Board, type Region } from "./features.js";

// PDF.js can reconstruct a page from an interrupted save. For a reference we require
// a final cross-reference table or stream, not a best-effort rendering of a fragment.
export function completeOutput(bytes: Buffer) {
  if (bytes.toString("latin1", 0, 5) !== "%PDF-") return false;
  const footer = /startxref\s+([0-9]{1,10})\s+%%EOF[\s\x00]*$/.exec(bytes.subarray(-4096).toString("latin1"));
  if (!footer) return false;
  const pos = Number(footer[1]);
  return (
    pos >= 8 && pos < bytes.length && /^(?:xref\s|\d+\s+\d+\s+obj\b)/.test(bytes.toString("latin1", pos, pos + 48))
  );
}

// Point coordinates, origin at the displayed board's upper-left, +y down.
// Never store text, object names, layer names, links, swatch names or scriptable PDF values.
const finite = z.number().finite().min(-1e7).max(1e7);
const box = z.tuple([finite, finite, finite.nonnegative(), finite.nonnegative()]);
export const frame = z
  .object({
    box,
    font: fontId.optional(),
    sizePt: finite.positive(),
    tracking: z.number().int().min(-1000).max(10000).optional(),
  })
  .strict();
const ink = z.union([
  z.tuple([z.literal("CMYK"), finite, finite, finite, finite]),
  z.tuple([z.literal("RGB"), finite, finite, finite]),
  z.tuple([z.enum(["Gray", "SpotTint"]), finite]),
]);
const node = z
  .object({
    parent: z.number().int().min(-1),
    kind: z.enum(["layer", "group", "text", "path", "compound", "raster", "masked", "other"]),
    box: box.optional(),
    fill: ink.optional(),
    strokePt: finite.nonnegative().optional(),
    style: frame.omit({ box: true }).optional(),
  })
  .strict();
export const nativePage = z
  .object({
    index: z.number().int().nonnegative().max(39),
    page: z.number().int().min(1).max(24),
    pages: z.number().int().min(1).max(24),
    widthPt: finite.positive(),
    heightPt: finite.positive(),
    nodes: z.array(node).max(5000),
    bytes: z
      .number()
      .int()
      .positive()
      .max(12 * 1024 ** 2),
    width: z.number().int().min(300).max(1200),
  })
  .strict()
  .refine(
    (r) =>
      r.page <= r.pages &&
      r.nodes.every(
        (n, i) =>
          n.parent < i &&
          (n.parent === -1 || ["layer", "group"].includes(r.nodes[n.parent]!.kind)) &&
          (n.kind === "layer" ? !n.box : !!n.box) &&
          (!n.style || n.kind === "text")
      )
  );
export type NativePage = z.infer<typeof nativePage>;
export type Frame = z.infer<typeof frame>;
export type Structure = {
  source: "pdf" | "illustrator";
  page: number;
  pages: number;
  widthPt: number;
  heightPt: number;
  textCount: number;
  vectorCount: number;
  imageCount: number;
  // PDF path-command bounds before clipping. Not Illustrator paths or printable colors.
  pathBoxes?: number[][];
  incompletePathBoxes?: boolean;
  ambiguousText?: boolean;
  frames: Frame[];
  nodes?: NativePage["nodes"];
};
export function fromNative(p: NativePage): Structure {
  const count = (...kinds: string[]) => p.nodes.filter((n) => kinds.includes(n.kind)).length;
  return {
    source: "illustrator",
    page: p.page,
    pages: p.pages,
    widthPt: p.widthPt,
    heightPt: p.heightPt,
    textCount: count("text"),
    vectorCount: count("path", "compound"),
    imageCount: count("raster"),
    nodes: p.nodes,
    frames: p.nodes.flatMap((n) => (n.style && n.box ? [{ ...n.style, box: n.box }] : [])),
  };
}
export function safeFont(value: unknown) {
  if (typeof value !== "string") return undefined;
  const font = fontId.safeParse(value.replace(/^[A-Z]{6}\+/, ""));
  return font.success ? font.data : undefined;
}

// A title box comes from the image; a run is never promoted merely because it is the largest text.
// PDF bounds describe the text's em box. AI DOM bounds describe the visible object.
function resolveStyle(s: Structure, title: Region) {
  if (s.ambiguousText) return;
  const [l, t, w, h] = title;
  const matches = s.frames.filter(({ box: [x, y, width, height] }) => {
    const a = x / s.widthPt,
      b = y / s.heightPt,
      c = width / s.widthPt,
      d = height / s.heightPt;
    if (c <= 0 || d <= 0 || c / w < 0.72 || c / w > 1.32 || d / h < 0.65 || d / h > 1.85) return false;
    const overlap =
      Math.max(0, Math.min(l + w, a + c) - Math.max(l, a)) * Math.max(0, Math.min(t + h, b + d) - Math.max(t, b));
    return overlap / (w * h) >= 0.7 && overlap / (c * d) >= 0.48;
  });
  if (matches.length !== 1) return;
  // A small second run can be punctuation or a second font in the same title.
  // Withhold the style if it also falls within that region.
  if (
    s.frames.some((frame) => {
      if (frame === matches[0]) return false;
      const [x, y, width, height] = frame.box;
      const cx = (x + width / 2) / s.widthPt,
        cy = (y + height / 2) / s.heightPt;
      return cx >= l && cx <= l + w && cy >= t && cy <= t + h;
    })
  )
    return;
  const { font, sizePt, tracking } = matches[0]!;
  const result = titleStyle.safeParse({
    source: s.source,
    font,
    typeRatio: round(sizePt / s.heightPt),
    ...(s.source === "illustrator" ? { tracking } : {}),
  });
  return result.success ? result.data : undefined;
}
export function attachStructure(board: Board, s: Structure) {
  const title = board.estimated.title;
  const style = title && resolveStyle(s, title);
  if (style) board.observed.titleStyle = style;
  else delete board.observed.titleStyle;
  board.basis = [
    ...board.basis,
    s.source === "pdf" ? "pdf-output" : "illustrator-dom",
    ...(style ? ["matched-text-region"] : []),
  ];
  return board;
}
export function structureLabel(board: Board, s: Structure) {
  const style = board.observed.titleStyle;
  const source = s.source === "pdf" ? "PDF 출력면" : "Illustrator 활성 아트보드";
  return [
    source + " " + s.page + "/" + s.pages + " · " + round(s.widthPt) + " × " + round(s.heightPt) + " pt",
    s.source === "pdf"
      ? "문자 구간 " + s.textCount + " · 경로 명령 " + s.vectorCount + " · 이미지 명령 " + s.imageCount
      : "레이어 " +
        s.nodes!.filter((n) => n.kind === "layer").length +
        " · 그룹 " +
        s.nodes!.filter((n) => n.kind === "group").length +
        " · 문자 " +
        s.textCount +
        " · 도형 " +
        s.vectorCount +
        " · 이미지 " +
        s.imageCount,
    style
      ? "상호와 겹친 문자    " +
        (style.font ?? "글꼴 미확인") +
        " · 크기/판 높이 " +
        (style.typeRatio * 100).toFixed(1) +
        "%" +
        (style.tracking === undefined ? "" : " · 자간 " + style.tracking)
      : "상호 서식 미확인 · 윤곽선, 이미지, 혼합 서식이나 불확실한 영역은 추정하지 않습니다.",
  ].join("\n        ");
}
