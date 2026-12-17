import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PNG } from "pngjs";
import { BriefSchema, dimensions, example, parseKorean } from "../src/brief.js";
import { business, compileChecked, initialPlan, layout, reviseName } from "../src/design.js";
import { fit, shape } from "../src/font.js";
import { comparePixels, evaluate, improved, inspectContent, assertSameObjects } from "../src/quality.js";
import { renderLocal, widths } from "../src/render.js";
import { propose } from "../src/project.js";
const b = parseKorean(example);
const draft = initialPlan(b);
const first = renderLocal(draft);
const before = evaluate(b, draft, first.inspection, first.images);
const suggestion = propose(before);
const revision = reviseName(draft, b, suggestion.fraction, suggestion.tracking);
const second = renderLocal(revision.plan);
const after = evaluate(b, revision.plan, second.inspection, second.images);

test("한국어 예시와 JSON 의뢰서의 필수 정보 일치", () => {
  const expected = BriefSchema.parse(JSON.parse(readFileSync("fixtures/dental.json", "utf8")));
  assert.deepEqual(dimensions(b), dimensions(expected));
  assert.deepEqual(initialPlan(expected), draft);
  assert.equal(b.businessName, "서울바른치과");
  assert.equal(draft.elements.filter((e) => e.type === "text").length, 1);
  assert.equal(draft.document.units, "pt");
});
test("표기 순서·소수점·단위·쉼표·명시적 공백 상호", () => {
  for (const example of ["세로 90cm 가로 4미터", "가로 4,000mm 세로 900밀리미터", "4m × 0.9m", "400cm x 900mm"]) {
    const r = parseKorean(example + " 서울바른치과");
    assert.equal(r.productionWidthMm, 4000);
    assert.equal(r.productionHeightMm, 900);
  }
  const r = parseKorean('4m × 900mm 상호명 "서울 바른치과" 전화 02-0000-0000');
  assert.equal(r.businessName, "서울 바른치과");
  assert.equal(r.phone, "02-0000-0000");
  assert.equal(parseKorean("4m × 900mm 서울바른치과의원").businessName, "서울바른치과의원");
});
test("명확하지 않은 문구, 잘못된 번호와 규격은 추측하지 않음", () => {
  for (const value of [
    "4 x 900mm 서울바른치과",
    "세로 3m 세로 1m 서울바른치과",
    "1m × 0m 서울바른치과",
    "4m × 90cm",
    "4m × 90cm 강남치과 부천치과",
    "4m × 90cm 서울바른치과 010-1234-56789",
    "4m × 90cm 서울바른치과 02-111-2222 02-111-3333",
    "4m × 90cm 서울바른치과 주소 강남대로",
    "4m × 90cm 새 서울바른치과",
    "4m × 90cm 서울바른치과 빨강",
    "4m × 90cm 서울바른치과 5m",
  ])
    assert.throws(() => parseKorean(value), value);
  for (const key of [
    { productionWidthMm: Infinity },
    { workingScale: 0 },
    { businessName: "망가진�문자열" },
    { background: "white" },
    { font: "Fake" },
    { logo: "missing" },
    { js: "no" },
  ])
    assert.throws(() => BriefSchema.parse({ ...b, ...key }));
});
test("4m와 10m 설계의 실물 mm·문서 pt·배율 분리", () => {
  for (const [w, h] of [
    [4000, 900],
    [10000, 1500],
  ] as const) {
    const v = { ...b, productionWidthMm: w, productionHeightMm: h };
    const d = dimensions(v);
    assert.equal(d.workingScale, 0.1);
    assert.equal(d.documentWidthMm, w / 10);
    assert(Math.abs((d.heightPt * 25.4) / 72 / d.workingScale - h) < 0.001);
    assert.equal(d.printProfile, null);
    assert.equal(d.outputApproved, false);
    const plan = initialPlan(v);
    assert(compileChecked(plan).stopOnError);
    assert.equal(inspectContent(v, plan, renderLocal(plan).inspection).length, 0);
  }
  assert.throws(() => dimensions({ ...b, productionWidthMm: 10000, workingScale: 1 }));
  assert.throws(() => initialPlan({ ...b, primary: b.background }));
  assert.throws(() => initialPlan({ ...b, businessName: "대한민국전국어린이청소년이비인후과서울바른치과" }));
});
test("가짜 글리프 미허용, 실측 외곽·자간·맞춤 크기", () => {
  const m = shape(b.businessName, 100, 0);
  assert.deepEqual(
    m.glyphs.map((g) => g.id),
    [6940, 8376, 5652, 4984, 10328, 1788]
  );
  assert.equal(m.font, "Pretendard-ExtraBold");
  assert.equal(m.width, (10582 * 100) / 2048);
  assert(Math.abs(shape(b.businessName, 100, 30).width - m.width - 15) < 0.001);
  assert.throws(() => shape("서울\u{10FFFF}", 100, 0), /글리프/);
  assert.throws(() => fit("서울", { x: 0, y: 0, width: 0.01, height: 0.01 }, 0, 1));
});
test("저장 전 검증이 문구·크기·잘림·폰트·UUID·로고 등 누락을 차단", () => {
  type Snapshot = typeof first.inspection;
  const alterations: ((s: Snapshot) => void)[] = [
    (d) => d.items.pop(),
    (d) => d.items.shift(),
    (d) => d.items.splice(1, 1),
    (d) => d.failed.push("partial"),
    (d) => d.warnings.push("fallback"),
    (d) => (d.truncated = true),
    (d) => d.widthPt++,
    (d) => (d.items.at(-1)!.contents = "서울다른치과"),
    (d) => (d.items.at(-1)!.hidden = true),
    (d) => (d.items.at(-1)!.font = "Other"),
    (d) => (d.items.at(-1)!.overflow = true),
    (d) => (d.items.at(-1)!.bounds.x = 0),
    (d) => (d.items.at(-1)!.tracking = 40),
    (d) => (d.items[1]!.uuid = d.items[0]!.uuid),
    (d) => d.items.push(d.items[1]!),
    (d) => (d.items[2]!.pointCount = 1),
    (d) => (d.items[1]!.fill.hex = "#FFFFFF"),
    (d) => (d.items[0]!.bounds.width *= 0.5),
    (d) => d.layers.reverse(),
    (d) => (d.items[1]!.locked = true),
  ];
  for (const alter of alterations) {
    const doc = structuredClone(first.inspection);
    alter(doc);
    assert(inspectContent(b, draft, doc).length > 0, String(alter));
    assert.throws(() => evaluate(b, draft, doc, first.images));
  }
});
test("선택 항목도 입력되면 한 글자까지 보전", () => {
  const withTel = { ...b, phone: "02-0000-0000" };
  const plan = initialPlan(withTel);
  const r = renderLocal(plan);
  assert.deepEqual(evaluate(withTel, plan, r.inspection, r.images).errors, []);
  r.inspection.items.at(-1)!.contents = "02-0000-0001";
  assert(inspectContent(withTel, plan, r.inspection).includes("phone 필수 문구 불일치"));
});
test("네 가지 해상도를 디코딩해 확인하고 손상·잘못된 크기·빈 이미지 거부", () => {
  for (const w of widths) {
    const png = PNG.sync.read(first.images.get(w)!);
    assert.equal(png.width, w);
    assert.equal(png.height, (w * 900) / 4000);
  }
  const images = new Map(first.images);
  images.set(1200, Buffer.from("wrong"));
  assert.throws(() => evaluate(b, draft, first.inspection, images));
  images.set(1200, first.images.get(400)!);
  assert.throws(() => evaluate(b, draft, first.inspection, images));
  const blank = new PNG({ width: 1200, height: 270 });
  blank.data.fill(255);
  images.set(1200, PNG.sync.write(blank));
  assert.throws(() => evaluate(b, draft, first.inspection, images));
});
test("상호 한 개만 수정, 심볼 외 픽셀 변경 검사, 악화 시 이전 후보 유지", () => {
  assert.deepEqual(
    revision.diff.changed.map((e) => e.name),
    [business]
  );
  assertSameObjects(first.inspection.items, second.inspection.items);
  assert.equal(improved(before, after), true);
  assert.equal(improved(after, before), false);
  assert.equal(improved(before, before), false);
  const delta = comparePixels(first.images.get(1200)!, second.images.get(1200)!, first.inspection, layout(b).slot);
  assert(delta.changed > 10000);
  assert.equal(delta.outsideNameSlot, 0);
  const wrong = PNG.sync.read(second.images.get(1200)!);
  wrong.data[0] = 0;
  assert.equal(
    comparePixels(first.images.get(1200)!, PNG.sync.write(wrong), first.inspection, layout(b).slot)
      .outsideNameSlot,
    1
  );
  const swapped = structuredClone(second.inspection);
  swapped.items[1]!.uuid = "other";
  assert.throws(() => assertSameObjects(first.inspection.items, swapped.items));
});
