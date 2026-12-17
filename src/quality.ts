import { PNG } from "pngjs";
import { analyzeComposition } from "#mcp/design-engine/composition/analyzer.js";
import { contrastRatio, hexToRgb } from "#mcp/utils/colors.js";
import type { DesignPlan } from "#mcp/schemas/design-plan.js";
import { type Brief } from "./brief.js";
import { business, compileChecked, layout, symbolGroup, logoParts } from "./design.js";
import { shape, type Box } from "./font.js";
import { InspectionSchema, type Inspection, type Item, widths } from "./render.js";

const right = (b: Box) => b.x + b.width;
const bottom = (b: Box) => b.y + b.height;
const inside = (a: Box, b: Box, t = 0) =>
  a.x >= b.x - t && a.y >= b.y - t && right(a) <= right(b) + t && bottom(a) <= bottom(b) + t;
const overlaps = (a: Box, b: Box) => right(a) > b.x && right(b) > a.x && bottom(a) > b.y && bottom(b) > a.y;
const near = (a: number, b: number, t = 0.05) => Math.abs(a - b) <= t;
const boxNear = (a: Box, b: Box, t: number) =>
  near(a.x, b.x, t) && near(a.y, b.y, t) && near(a.width, b.width, t) && near(a.height, b.height, t);
const rounded = (x: number) => Math.round(x * 1000) / 1000;

export function inspectContent(b: Brief, plan: DesignPlan, raw: unknown) {
  const doc = InspectionSchema.parse(raw);
  const { dims, slot, phoneSlot, logo } = layout(b);
  const w = dims.widthPt,
    h = dims.heightPt;
  const errors: string[] = [];
  const check = (test: boolean, reason: string) => {
    if (!test) errors.push(reason);
  };
  const c = compileChecked(plan);
  check(!doc.truncated && !doc.failed.length && !doc.warnings.length, "검사 누락, 실행 실패 또는 경고");
  check(
    near(doc.widthPt, w) && near(doc.heightPt, h) && near(c.width, w) && near(c.height, h),
    "실물 규격 또는 작업 축척 불일치"
  );
  check(JSON.stringify(doc.layers) === JSON.stringify(c.layers), "레이어 순서 불일치");
  const names = ["Background", ...logoParts, business, ...(b.phone ? ["phone"] : [])];
  check(names.length === doc.items.length && names.length === c.elements.length, "객체 수 불일치");
  check(new Set(doc.items.map((i) => i.uuid)).size === doc.items.length, "UUID 중복");
  for (const name of names) {
    const targets = doc.items.filter((i) => i.name === name);
    const item = targets[0];
    const spec = c.elements.find((e) => e.name === name);
    if (targets.length !== 1 || !spec || !item) {
      errors.push(name + " 대상 누락 또는 중복");
      continue;
    }
    const { bounds } = item;
    check(
      item.layer === spec.layer && !item.hidden && item.opacity === 100,
      name + " 레이어 또는 표시 상태 불일치"
    );
    check(inside(bounds, { x: 0, y: 0, width: w, height: h }, 0.05), name + " 아트보드 이탈");
    if (name === "Background") {
      check(
        item.type === "PathItem" &&
          item.locked &&
          item.closed === true &&
          item.pointCount === 4 &&
          boxNear(bounds, { x: 0, y: 0, width: w, height: h }, 0.05) &&
          item.fill.hex === b.background,
        "배경 규격 또는 색 불일치"
      );
      continue;
    }
    check(!item.locked, name + " 잠김");
    if (name === business || name === "phone") {
      const expected = name === business ? b.businessName : b.phone!;
      check(
        item.type === "TextFrame" && item.contents === expected && spec.content === expected,
        name + " 필수 문구 불일치"
      );
      check(
        item.font === b.font && (doc.source !== "illustrator" || item.editable === true),
        name + " 서체 불일치 또는 편집 불가"
      );
      check(item.fill.hex === b.primary && item.overflow === false, name + " 색 불일치 또는 잘림");
      const tolerance = doc.source === "illustrator" ? Number(spec.fontSize) * 0.041 : 0.001;
      check(
        item.tracking === spec.tracking && near(item.fontSize ?? 0, Number(spec.fontSize), tolerance),
        name + " 크기 또는 자간 불일치"
      );
      check(inside(bounds, name === business ? slot : phoneSlot, 0.3), name + " 할당한 영역 이탈");
      if (spec.type !== "text") {
        errors.push(name + " 텍스트가 아닌 설계");
        continue;
      }
      const sized = shape(expected, Number(spec.fontSize), Number(spec.tracking));
      const target = { x: Number(spec.x), y: Number(spec.y), width: sized.width, height: sized.height };
      check(boxNear(bounds, target, Math.max(0.3, sized.height * 0.04)), name + " 측정 외곽과 설계 오차 초과");
    } else {
      const fill = name === logoParts[0] ? b.primary : b.accent;
      check(
        item.type === "PathItem" &&
          item.closed === true &&
          item.fill.hex === fill &&
          Array.isArray(spec.points) &&
          item.pointCount === spec.points.length &&
          inside(bounds, logo, 0.5),
        name + " 심볼 누락 또는 경로 불일치"
      );
      if (doc.source === "illustrator") check(item.group === symbolGroup(b), name + " 심볼 그룹 불일치");
    }
  }
  for (const t of doc.items.filter((i) => i.type === "TextFrame")) {
    for (const o of doc.items)
      if (o !== t && o.name !== "Background" && overlaps(t.bounds, o.bounds))
        errors.push(t.name + " / " + o.name + " 겹침");
  }
  return errors;
}

function png(bytes: Buffer, expectedWidth: number, ratio: number) {
  if (
    bytes.length < 24 ||
    Math.abs(bytes.readUInt32BE(16) - expectedWidth) > 1 ||
    Math.abs(bytes.readUInt32BE(20) - expectedWidth / ratio) > 1
  )
    throw Error("PNG 크기가 규격과 다릅니다.");
  return PNG.sync.read(bytes);
}
function pixelBox(b: Box, width: number, height: number, doc: Inspection) {
  return {
    x: Math.round((b.x * width) / doc.widthPt),
    y: Math.round((b.y * height) / doc.heightPt),
    width: Math.round((b.width * width) / doc.widthPt),
    height: Math.round((b.height * height) / doc.heightPt),
  };
}

// The distances are measured on the rendered PNG. Column gaps can be internal counters, not linguistic boundaries.
export function observe(bytes: Buffer, width: number, b: Brief, doc: Inspection) {
  const image = png(bytes, width, b.productionWidthMm / b.productionHeightMm);
  const { width: w, height: h, data } = image;
  const { r, g, b: blue } = hexToRgb(b.background);
  const { slot, logo, phoneSlot } = layout(b);
  const threshold = (hex: string) => {
    const color = hexToRgb(hex);
    return Math.max(24, Math.hypot(color.r - r, color.g - g, color.b - blue) * 0.45);
  };
  const ink = (x: number, y: number, cut: number) => {
    const k = (y * w + x) * 4;
    if (data[k + 3] !== 255) throw Error("미리보기에 투명 픽셀이 있습니다.");
    return Math.hypot(data[k]! - r, data[k + 1]! - g, data[k + 2]! - blue) > cut;
  };
  const region = (box: Box, cut: number) => {
    const a = pixelBox(box, w, h, doc);
    let left = w,
      top = h,
      last = -1,
      low = -1,
      pixels = 0;
    const gaps: number[] = [];
    for (let x = Math.max(0, a.x - 1); x < Math.min(w, right(a) + 1); x++) {
      let hit = false;
      for (let y = Math.max(0, a.y - 1); y < Math.min(h, bottom(a) + 1); y++) {
        if (!ink(x, y, cut)) continue;
        pixels++;
        hit = true;
        top = Math.min(top, y);
        low = Math.max(low, y);
      }
      if (hit) {
        if (last >= 0 && last + 1 < x) gaps.push(x - last - 1);
        last = x;
        left = Math.min(left, x);
      }
    }
    if (!pixels) throw Error("PNG에서 필수 영역이 비었습니다.");
    return {
      left,
      right: last,
      top,
      bottom: low,
      width: last - left + 1,
      height: low - top + 1,
      pixels,
      minimumBlankColumns: gaps.length ? Math.min(...gaps) : null,
    };
  };
  const text = region(slot, threshold(b.primary)),
    symbol = region(logo, Math.min(threshold(b.primary), threshold(b.accent)));
  const phone = b.phone ? region(phoneSlot, threshold(b.primary)) : undefined;
  const margins = { left: symbol.left, right: w - text.right - 1 };
  const gap = text.left - symbol.right - 1;
  if (gap < 1 || Math.min(margins.left, margins.right, text.top, h - 1 - text.bottom) < 1)
    throw Error("PNG 경계 또는 간격 오류");
  const name = doc.items.find((i) => i.name === business)!;
  const target = pixelBox(name.bounds, w, h, doc);
  if (
    Math.abs(target.width - text.width) > 2 ||
    Math.abs(target.height - text.height) > 2 ||
    Math.abs(target.x - text.left) > 2 ||
    Math.abs(target.y - text.top) > 2
  )
    throw Error("PNG와 상호 외곽이 일치하지 않습니다.");
  if (phone && w >= 399) {
    const p = pixelBox(doc.items.find((i) => i.name === "phone")!.bounds, w, h, doc);
    if (
      Math.abs(p.width - phone.width) > 2 ||
      Math.abs(p.height - phone.height) > 2 ||
      Math.abs(p.x - phone.left) > 2 ||
      Math.abs(p.y - phone.top) > 2
    )
      throw Error("PNG와 전화번호 외곽이 일치하지 않습니다.");
  }
  // Interior samples only. Antialiasing can remove exact matches from a thumbnail.
  const fillCoverage: Record<string, number> = {};
  if (w >= 399)
    for (const item of doc.items) {
      const box = pixelBox(item.bounds, w, h, doc);
      const rgb = hexToRgb(item.fill.hex);
      let samples = 0,
        matched = 0;
      for (let y = Math.max(box.y, 0); y < Math.min(h, bottom(box)); y++) {
        for (let x = Math.max(box.x, 0); x < Math.min(w, right(box)); x++) {
          const k = (y * w + x) * 4;
          samples++;
          if (
            data[k + 3] === 255 &&
            Math.abs(data[k]! - rgb.r) <= 20 &&
            Math.abs(data[k + 1]! - rgb.g) <= 20 &&
            Math.abs(data[k + 2]! - rgb.b) <= 20
          )
            matched++;
        }
      }
      if (!samples || matched / samples < (item.name === "Background" ? 0.25 : 0.035))
        throw Error("PNG 필수 색 또는 객체 누락 " + item.name);
      fillCoverage[item.name] = rounded(matched / samples);
    }
  return {
    width: w,
    height: h,
    text,
    symbol,
    phone,
    margins,
    gap,
    fillCoverage,
    imbalance: rounded(Math.abs(margins.left - margins.right) / w),
  };
}

export function evaluate(b: Brief, plan: DesignPlan, doc: Inspection, images: Map<number, Buffer>) {
  const errors = inspectContent(b, plan, doc);
  if (errors.length) throw Error("검증 실패 " + errors.join(" / "));
  const observations = widths.map((w) => observe(images.get(w)!, w, b, doc));
  const { score, findings, metrics } = analyzeComposition(doc.items, { width: doc.widthPt, height: doc.heightPt });
  const name = doc.items.find((i) => i.name === business)!;
  const textFill = rounded(name.bounds.width / layout(b).slot.width);
  const { width, height } = name.bounds;
  const normal = observations[1]!,
    small = observations[3]!;
  const issues: string[] = [];
  if (normal.imbalance > 0.025) issues.push("시안의 좌우 여백 차이가 큽니다.");
  if (textFill < 0.94 && height / layout(b).slot.height < 0.94) issues.push("상호를 확대할 여지가 있습니다.");
  if ((normal.text.minimumBlankColumns ?? 0) < 3 && b.businessName.length > 2)
    issues.push("축소 시 인접한 획 사이의 간격을 확인하세요.");
  return {
    source: doc.source,
    errors,
    issues,
    productionApproved: false,
    geometry: {
      widthPt: doc.widthPt,
      heightPt: doc.heightPt,
      textFill,
      inkWidthPt: rounded(width),
      inkHeightPt: rounded(height),
      legacyEstimatePt: rounded(b.businessName.length * name.fontSize! * 0.55),
      tracking: name.tracking!,
      fontSizePt: rounded(name.fontSize!),
      contrast: rounded(contrastRatio(b.primary, b.background)),
      thumbnailNamePx: small.text.height,
    },
    observations,
    composition: { source: doc.source, score, findings, metrics },
  };
}
export type Evaluation = ReturnType<typeof evaluate>;
export function lettering(b: Partial<Brief>, normal: Evaluation["observations"][number]) {
  const cramped = (normal.text.minimumBlankColumns ?? 0) < 3;
  const tracking = cramped ? 26 : 12;
  return {
    fraction: (b.namePercent ?? 100) / 100,
    tracking: b.tracking ?? tracking,
    reason:
      b.namePercent !== undefined || b.tracking !== undefined
        ? "확인한 상호 크기와 글자 간격을 수정안에 적용"
        : cramped
          ? "상호 영역을 넓게 사용하고 좁은 획 간격을 완화"
          : "상호 영역 안에서 크기와 간격을 조정",
  };
}

// Preserve the earlier version unless the small preview holds up and margins or text coverage improve.
export function improved(first: Evaluation, next: Evaluation) {
  if (first.source !== next.source || next.errors.length || next.issues.length > first.issues.length) return false;
  const a = first.observations[1]!,
    b = next.observations[1]!;
  return (
    next.geometry.thumbnailNamePx >= first.geometry.thumbnailNamePx &&
    b.imbalance <= a.imbalance + 0.005 &&
    (next.issues.length < first.issues.length || next.geometry.textFill > first.geometry.textFill + 0.02)
  );
}

export function comparePixels(before: Buffer, after: Buffer, doc: Inspection, region: Box) {
  const ratio = doc.widthPt / doc.heightPt;
  const a = png(before, 1200, ratio),
    b = png(after, 1200, ratio);
  if (a.width !== b.width || a.height !== b.height) throw Error("이미지 크기 변경");
  const box = pixelBox(region, a.width, a.height, doc);
  let changed = 0,
    outside = 0;
  for (let i = 0; i < a.width * a.height; i++) {
    const k = i * 4,
      x = i % a.width,
      y = Math.floor(i / a.width);
    if (a.data.readUInt32LE(k) === b.data.readUInt32LE(k)) continue;
    changed++;
    if (x < box.x - 2 || x > right(box) + 2 || y < box.y - 2 || y > bottom(box) + 2) outside++;
  }
  return { width: a.width, height: a.height, changed, outsideNameSlot: outside };
}

export function assertSameObjects(before: Item[], after: Item[], allowNameResize = true) {
  if (before.length !== after.length) throw Error("객체 수 변경");
  for (const prev of before) {
    const next = after.filter((i) => i.uuid === prev.uuid);
    const item = next[0];
    if (
      next.length !== 1 ||
      !item ||
      item.name !== prev.name ||
      item.layer !== prev.layer ||
      item.type !== prev.type
    )
      throw Error("객체 식별 실패 " + prev.name);
    const resized = allowNameResize && prev.name === business;
    if (
      prev.fill.hex !== item.fill.hex ||
      prev.contents !== item.contents ||
      prev.font !== item.font ||
      prev.locked !== item.locked ||
      prev.hidden !== item.hidden ||
      prev.opacity !== item.opacity ||
      prev.group !== item.group ||
      prev.closed !== item.closed ||
      prev.pointCount !== item.pointCount ||
      (!resized &&
        (!boxNear(prev.bounds, item.bounds, 0.05) ||
          prev.tracking !== item.tracking ||
          !near(prev.fontSize ?? 0, item.fontSize ?? 0, 0.05)))
    )
      throw Error("수정 대상 바깥의 객체가 변경되었습니다.");
  }
}
