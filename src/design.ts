import { compilePlan } from "#mcp/design-engine/compiler.js";
import { revisePlan } from "#mcp/design-engine/revision.js";
import { validatePlan } from "#mcp/design-engine/validator/validate.js";
import type { DesignPlan, DesignPlanInput } from "#mcp/schemas/design-plan.js";
import { contrastRatio } from "#mcp/utils/colors.js";
import { type Brief, dimensions } from "./brief.js";
import { fit, shape, type Box } from "./font.js";

export const business = "business_name";
export const logoParts = ["logo_navy", "logo_teal", "logo_glint"] as const;
export const logoGroup = "dental_symbol";
export const symbolGroup = (b: Brief) => (b.category === "dental_clinic" ? logoGroup : b.category + "_symbol");
const labels = { dental_clinic: "치과", academy: "학원", hospital: "병원", shop: "매장" };
export const layers = ["01 상호", "02 심볼", "03 배경"] as const;

// Closed cubic contours in a 100 × 100 design grid. Each knot is [x,y,inX,inY,outX,outY].
type Knot = [number, number, number?, number?, number?, number?];
const contours: Knot[][] = [
  [
    [59, 11, 50, 11, 48, 21],
    [36, 18, 44, 21, 22, 13],
    [17, 40, 10, 24, 21, 52],
    [27, 75, 24, 66, 29, 82],
    [34, 74, 32, 82, 40, 54],
    [61, 62, 53, 51, 51, 59],
    [43, 85, 47, 70, 38, 102],
    [17, 84, 22, 102, 12, 66],
    [2, 37, 8, 55, -5, 10],
    [33, 3, 12, -5, 43, 6],
  ],
  [
    [30, 44, 43, 51, 46, 46],
    [79, 35, 67, 43, 90, 29],
    [89, 54, 94, 39, 85, 66],
    [83, 83, 85, 74, 79, 102],
    [57, 86, 62, 103, 55, 78],
    [53, 69, 56, 73, 60, 68],
    [66, 79, 62, 79, 70, 79],
    [76, 52, 71, 64, 62, 57],
  ],
  [
    [82, 0, 80, 9, 84, 9],
    [97, 15, 88, 13, 88, 17],
    [82, 30, 84, 21, 80, 21],
    [67, 15, 76, 17, 76, 13],
  ],
];

const symbols: Record<Brief["category"], Knot[][]> = {
  dental_clinic: contours,
  academy: [
    [
      [3, 20, 18, 20, 17, 20],
      [47, 37, 35, 24, 47, 37],
      [47, 93],
      [3, 76, 29, 79, 3, 76],
    ],
    [
      [53, 37, 53, 37, 65, 24],
      [97, 20, 82, 20, 97, 20],
      [97, 76, 97, 76, 71, 79],
      [53, 93],
    ],
    [
      [50, 1],
      [65, 14],
      [50, 27],
      [35, 14],
    ],
  ],
  hospital: [
    [
      [45, 94, 28, 80, 45, 94],
      [45, 63, 45, 63, 22, 53],
      [5, 21, 10, 46, 0, 60],
    ],
    [
      [55, 94, 55, 94, 72, 80],
      [95, 21, 100, 60, 90, 46],
      [55, 63, 78, 53, 55, 63],
    ],
    [
      [50, 5, 39, 5, 61, 5],
      [69, 24, 69, 13, 69, 35],
      [50, 43, 61, 43, 39, 43],
      [31, 24, 31, 35, 31, 13],
    ],
  ],
  shop: [
    [
      [9, 40],
      [29, 40],
      [29, 75],
      [71, 75],
      [71, 40],
      [91, 40],
      [91, 94],
      [9, 94],
    ],
    [
      [1, 34],
      [14, 6],
      [86, 6],
      [99, 34],
    ],
    [
      [39, 41],
      [61, 41],
      [61, 65],
      [39, 65],
    ],
  ],
};
function symbol(x: number, y: number, size: number, category: Brief["category"]) {
  const X = (v: number) => x + (v * size) / 100,
    Y = (v: number) => y + (v * size) / 100;
  return symbols[category].map((knots, i) => ({
    type: "path" as const,
    name: logoParts[i]!,
    role: "logo",
    layer: layers[1],
    closed: true,
    fill: i === 0 ? "palette.primary" : "palette.accent",
    stroke: "none" as const,
    points: knots.map(([a, b, c, d, e, f]) => ({
      x: X(a),
      y: Y(b),
      corner: true,
      in: [X(c ?? a), Y(d ?? b)] as [number, number],
      out: [X(e ?? a), Y(f ?? b)] as [number, number],
    })),
  }));
}

export function validated(plan: unknown): DesignPlan {
  const checked = validatePlan(plan);
  if (!checked.valid || !checked.plan || checked.warnings.length)
    throw Error("설계 검증 실패 " + JSON.stringify([...checked.errors, ...checked.warnings]));
  return checked.plan;
}
export function compileChecked(plan: DesignPlan) {
  const compiled = compilePlan(validated(plan));
  const names = compiled.elements.map((e) => e.name);
  if (
    new Set(names).size !== names.length ||
    compiled.elements.some((e) => !["text", "rect", "path"].includes(String(e.type)))
  )
    throw Error("중복 객체 또는 지원하지 않는 객체");
  if (compiled.width > 16383 || compiled.height > 16383 || compiled.colorMode !== "RGB")
    throw Error("작업 문서 규격 또는 색상 모드 오류");
  compiled.stopOnError = true;
  return compiled;
}

export function layout(brief: Brief) {
  const dims = dimensions(brief);
  const { widthPt: w, heightPt: h } = dims;
  if (w / h < 2.8 || w / h > 7) throw Error("이 가로형 시험 템플릿은 가로세로비 2.8~7에서 지원됩니다.");
  if (contrastRatio(brief.primary, brief.background) < 4.5 || contrastRatio(brief.accent, brief.background) < 2)
    throw Error("배경 대비가 낮습니다. 색을 바꿔 주세요.");
  const maxWidth = Math.min(w * 0.86, h * 4.65);
  const size = Math.min(h * 0.6, maxWidth * 0.205) * ((brief.logoPercent ?? 100) / 100);
  const gap = Math.min(h * 0.19, maxWidth * 0.055);
  // Centre the logo and the maximum fitted text as one unit, including short shop names.
  const ink = shape(brief.businessName, 1, 26);
  const height = h * (brief.phone ? 0.48 : 0.62);
  const number = brief.phone ? shape(brief.phone, 1, 45) : undefined;
  const labelLimit = Math.max(
    (height * ink.width) / ink.height,
    number ? (h * 0.16 * number.width) / number.height : 0
  );
  const total = Math.min(maxWidth, size + gap + labelLimit);
  const edge = (w - total) / 2;
  const labelWidth = w - edge - (edge + size + gap);
  // Both text versions must fit the same slot. Reserve enough for the larger of
  // the draft and requested title, then centre the logo and the actual label together.
  const reserve = Math.max(0.84, (brief.namePercent ?? 100) / 100);
  const reservedWidth = labelWidth * reserve;
  const fullPhoneWidth = number ? Math.min(labelWidth, (h * 0.16 * number.width) / number.height) : 0;
  const usedWidth = Math.max(reservedWidth, fullPhoneWidth);
  const side = edge + (labelWidth - usedWidth) / 2;
  const start = side + size + gap;
  const slot: Box = {
    x: start + (usedWidth - reservedWidth) / 2,
    y: h * (brief.phone ? 0.135 : 0.19) + (height * (1 - reserve)) / 2,
    width: reservedWidth,
    height: height * reserve,
  };
  const phoneSlot: Box = { x: start, y: h * 0.705, width: usedWidth, height: h * 0.16 };
  return { dims, slot, phoneSlot, reserve, logo: { x: side, y: (h - size) / 2, width: size, height: size } };
}

export function nameFit(brief: Brief, fraction: number, tracking = -18) {
  const { slot, dims, reserve } = layout(brief);
  if (!(fraction > 0 && fraction <= 1)) throw Error("상호 크기 비율은 0 초과 1 이하여야 합니다.");
  const result = fit(brief.businessName, slot, tracking, Math.min(1, fraction / reserve));
  if (result.bounds.height < dims.heightPt * 0.26)
    throw Error("상호가 너무 작아집니다. 문구를 나누거나 다른 배치를 사용하세요.");
  return result;
}
export function initialPlan(brief: Brief): DesignPlan {
  const { dims, logo, phoneSlot } = layout(brief);
  const headline = nameFit(brief, 0.84);
  const text = (name: string, content: string, spec: ReturnType<typeof fit>) => ({
    type: "text" as const,
    name,
    role: name,
    content,
    layer: layers[0],
    font: brief.font,
    fontRole: "heading" as const,
    fontSize: spec.fontSize,
    tracking: spec.tracking,
    x: spec.bounds.x,
    y: spec.bounds.y,
    color: "palette.primary",
  });
  const plan: DesignPlanInput = {
    meta: {
      category: brief.category,
      style: labels[brief.category] + " 가로형 시험 시안",
      title: brief.businessName,
      template: (brief.category === "dental_clinic" ? "dental" : brief.category) + "-horizontal-1",
    },
    document: {
      name: `${brief.businessName} · ${dims.productionWidthMm}x${dims.productionHeightMm} mm · ${dims.workingScale}x`,
      width: dims.widthPt,
      height: dims.heightPt,
      units: "pt",
      colorMode: "RGB",
    },
    layers: layers.map((name) => ({ name })),
    typography: { heading: { fonts: [brief.font] }, body: { fonts: [brief.font] } },
    palette: {
      name: brief.category === "dental_clinic" ? "Dental" : labels[brief.category],
      colors: { primary: brief.primary, accent: brief.accent, background: brief.background, text: brief.primary },
    },
    background: { type: "solid", color: "palette.background" },
    swatches: false,
    elements: [
      ...symbol(logo.x, logo.y, logo.width, brief.category),
      text(business, brief.businessName, headline),
      ...(brief.phone ? [text("phone", brief.phone, fit(brief.phone, phoneSlot, 45, 1))] : []),
    ],
  };
  return validated(plan);
}

export function reviseName(previous: DesignPlan, brief: Brief, fraction: number, tracking = 26) {
  const { fontSize, bounds } = nameFit(brief, fraction, tracking);
  const updates = [{ name: business, x: bounds.x, y: bounds.y, fontSize, tracking }];
  const { plan, diff } = revisePlan(previous, { updates });
  if (
    diff.changed.length !== 1 ||
    diff.changed[0]?.name !== business ||
    diff.changed[0].fields.some((f) => !["x", "y", "fontSize", "tracking"].includes(f))
  )
    throw Error("상호 이외의 객체가 바뀌었거나 변경이 없습니다.");
  return { plan: validated(plan), diff, updates };
}
