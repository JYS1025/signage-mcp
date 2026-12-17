import { test } from "node:test";
import assert from "node:assert/strict";
import { PNG } from "pngjs";
import { example, parseKorean } from "../src/brief.js";
import { initialPlan, layout, reviseName } from "../src/design.js";
import { renderLocal } from "../src/render.js";
import { evaluate, comparePixels, improved } from "../src/quality.js";
import { propose } from "../src/project.js";

const baseline = parseKorean(example);
test("4·6글자, 3~10 m 및 소수점 비율의 최종 좌우 여백을 균형 있게 유지", () => {
  for (const [w, h] of [
    [3000, 940],
    [4000, 900],
    [4567, 888],
    [10000, 1500],
  ] as const) {
    for (const name of ["미소치과", "서울바른치과"]) {
      const b = { ...baseline, businessName: name, productionWidthMm: w, productionHeightMm: h };
      const p = initialPlan(b),
        a = renderLocal(p),
        before = evaluate(b, p, a.inspection, a.images);
      const choice = propose(before);
      const q = reviseName(p, b, choice.fraction, choice.tracking).plan;
      const c = renderLocal(q),
        after = evaluate(b, q, c.inspection, c.images);
      const { left, right } = after.observations[1]!.margins;
      assert(Math.abs(left - right) < 14, JSON.stringify({ w, h, name, left, right }));
      assert(improved(before, after));
      assert.equal(
        comparePixels(a.images.get(1200)!, c.images.get(1200)!, a.inspection, layout(b).slot).outsideNameSlot,
        0
      );
    }
  }
});
test("실제 PNG에서 청록 로고가 사라지거나 상호 색이 바뀌면 객체 정보가 정상이어도 거부", () => {
  const plan = initialPlan(baseline),
    a = renderLocal(plan);
  for (const color of [
    [0, 157, 153],
    [17, 47, 84],
  ]) {
    const png = PNG.sync.read(a.images.get(1200)!);
    for (let i = 0; i < png.data.length; i += 4) {
      if (color.every((v, k) => Math.abs(png.data[i + k]! - v) <= 23)) png.data.set([112, 30, 88], i);
    }
    const images = new Map(a.images);
    images.set(1200, PNG.sync.write(png));
    assert.throws(() => evaluate(baseline, plan, a.inspection, images), /PNG/);
  }
});
