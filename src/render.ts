import { Resvg } from "@resvg/resvg-js";
import { z } from "zod";
import type { DesignPlan } from "#mcp/schemas/design-plan.js";
import { compileChecked } from "./design.js";
import { shape, type Box } from "./font.js";

export const widths = [2400, 1200, 400, 160] as const;
export const previewFile = (width: number) => (width === 2400 ? "preview.png" : `preview-${width}.png`);
const finite = z.number().finite();
const boxSchema = z.object({ x: finite, y: finite, width: finite.positive(), height: finite.positive() });
export const ItemSchema = z.object({
  name: z.string().min(1),
  type: z.enum(["PathItem", "TextFrame"]),
  layer: z.string(),
  uuid: z.string().min(1),
  bounds: boxSchema,
  fill: z.object({ hex: z.string().regex(/^#[\dA-F]{6}$/i) }),
  hidden: z.boolean(),
  locked: z.boolean(),
  opacity: finite,
  contents: z.string().optional(),
  font: z.string().optional(),
  fontSize: finite.optional(),
  tracking: finite.optional(),
  overflow: z.boolean().optional(),
  editable: z.boolean().optional(),
  geometricBounds: boxSchema.optional(),
  glyphs: z.array(z.number().int().positive()).optional(),
  fontHash: z.string().optional(),
  advance: finite.optional(),
  group: z.string().optional(),
  pointCount: z.number().int().optional(),
  closed: z.boolean().optional(),
});
export type Item = z.infer<typeof ItemSchema>;
export const InspectionSchema = z.object({
  source: z.enum(["local-fontkit", "illustrator"]),
  widthPt: finite.positive(),
  heightPt: finite.positive(),
  layers: z.array(z.string()),
  items: z.array(ItemSchema),
  truncated: z.boolean(),
  failed: z.array(z.unknown()),
  warnings: z.array(z.string()),
  colorMode: z.literal("RGB"),
});
export type Inspection = z.infer<typeof InspectionSchema>;

const point = z.object({
  x: finite,
  y: finite,
  in: z.tuple([finite, finite]).optional(),
  out: z.tuple([finite, finite]).optional(),
});
const ink = z.object({ hex: z.string().regex(/^#[\da-fA-F]{6}$/) });
const path = z.object({
  points: z.array(point).min(2),
  closed: z.literal(true),
  fill: ink,
  stroke: z.literal("none"),
});
const rect = z.object({ ...boxSchema.shape, fill: ink, stroke: z.literal("none") });
const type = z.object({
  content: z.string(),
  font: z.tuple([z.string()]),
  fontSize: finite.positive(),
  tracking: finite,
  x: finite,
  y: finite,
  color: ink,
});
const opts = { font: { loadSystemFonts: false } };
const svg = (w: number, h: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;

function curve(points: z.infer<typeof point>[]) {
  let d = `M${points[0]!.x},${points[0]!.y}`;
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!,
      b = points[(i + 1) % points.length]!;
    d += `C${a.out ?? [a.x, a.y]} ${b.in ?? [b.x, b.y]} ${b.x},${b.y}`;
  }
  return d + "Z";
}
export function pathBox(d: string, w: number, h: number): Box {
  const box = new Resvg(svg(w, h, `<path d="${d}"/>`), opts).getBBox();
  if (!box) throw Error("벡터 경계 측정 실패");
  return { x: box.x, y: box.y, width: box.width, height: box.height };
}

// Local proof only. Render shaped glyph paths so no operating-system fallback can change the sample.
export function renderLocal(plan: DesignPlan, sizes: readonly (typeof widths)[number][] = widths) {
  const c = compileChecked(plan);
  const items: Item[] = [];
  const body = c.elements
    .map((el) => {
      const base = {
        name: String(el.name),
        layer: String(el.layer),
        uuid: "local:" + el.name,
        hidden: false,
        locked: !!el.locked,
        opacity: 100,
      };
      if (el.type === "rect") {
        const { x, y, width, height, fill } = rect.parse(el);
        items.push({
          ...base,
          type: "PathItem",
          fill,
          bounds: { x, y, width, height },
          closed: true,
          pointCount: 4,
        });
        return `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill.hex}"/>`;
      }
      if (el.type === "path") {
        const a = path.parse(el);
        const d = curve(a.points);
        items.push({
          ...base,
          type: "PathItem",
          bounds: pathBox(d, c.width, c.height),
          fill: a.fill,
          pointCount: a.points.length,
          closed: true,
        });
        return `<path d="${d}" fill="${a.fill.hex}"/>`;
      }
      if (el.type !== "text") throw Error("지원하지 않는 요소");
      const a = type.parse(el);
      const m = shape(a.content, a.fontSize, a.tracking);
      if (m.font !== a.font[0]) throw Error("요청한 폰트 불일치");
      items.push({
        ...base,
        type: "TextFrame",
        bounds: { x: a.x, y: a.y, width: m.width, height: m.height },
        contents: a.content,
        fill: a.color,
        font: m.font,
        fontHash: m.sha256,
        fontSize: a.fontSize,
        tracking: a.tracking,
        overflow: false,
        glyphs: m.glyphs.map((g) => g.id),
        advance: m.advance,
      });
      const outlines = m.glyphs
        .filter((g) => g.d)
        .map((g) => `<path transform="translate(${g.x} ${g.y})" d="${g.d}"/>`)
        .join("");
      return `<g fill="${a.color.hex}" transform="translate(${a.x} ${a.y}) scale(${m.scale} ${-m.scale}) translate(${-m.minX} ${-m.maxY})">${outlines}</g>`;
    })
    .join("");
  const proof = svg(c.width, c.height, body);
  const inspection = InspectionSchema.parse({
    source: "local-fontkit",
    widthPt: c.width,
    heightPt: c.height,
    layers: c.layers,
    items,
    truncated: false,
    failed: [],
    warnings: [],
    colorMode: c.colorMode,
  });
  const images = new Map<number, Buffer>();
  for (const width of sizes)
    images.set(width, new Resvg(proof, { ...opts, fitTo: { mode: "width", value: width } }).render().asPng());
  return { inspection, images };
}
