// A local test fixture only. The real kit never contains these PNGs or approval numbers.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { BriefSchema } from "../dist/src/brief.js";
import { initialPlan, reviseName } from "../dist/src/design.js";
import { renderLocal } from "../dist/src/render.js";

export function skillFixtures(target, count = 6) {
  const names = [
    "미소연습치과",
    "푸른연습치과",
    "솔빛연습치과",
    "가온연습치과",
    "은하연습치과",
    "하늘연습치과",
    "희망연습치과",
    "한강연습치과",
  ];
  for (let i = 0; i < count; i++) {
    const brief = BriefSchema.parse({
      category: "dental_clinic",
      businessName: names[i],
      productionWidthMm: 3790 + 80 * i,
      productionHeightMm: 900,
      primary: i === 5 ? "#512365" : "#10305A",
      accent: "#009983",
      logoPercent: 84 + i * 3,
    });
    const plan = reviseName(initialPlan(brief), brief, 0.92 + (i % 3) * 0.02, 17 + i * 4).plan;
    const width = i === 3 ? 2400 : 1200;
    writeFileSync(join(target, "검증용-" + (i + 1) + ".png"), renderLocal(plan, [width]).images.get(width), {
      flag: "wx",
      mode: 0o600,
    });
  }
}

// A controlled stress test, not a library of independent designs. Geometry covaries with
// the background. Left logo placement stays constant. The PNG reader never gets these labels.
export function layoutFixtures(target) {
  const prefixes = ["미소", "푸른", "솔빛", "가온", "은하", "하늘", "희망", "한강"];
  for (let n = 0; n < 32; n++) {
    const lower = n % 2 === 1;
    const brief = BriefSchema.parse({
      category: "dental_clinic",
      businessName:
        prefixes[(n + Math.floor(n / 8)) % 8] + ["연습", "실험", "시범", "예시"][Math.floor(n / 8)] + "치과",
      productionWidthMm: 3650 + n * 25,
      productionHeightMm: 900,
      background: lower ? "#10305A" : "#FFFFFF",
      primary: lower ? "#FFFFFF" : "#10305A",
      accent: lower ? "#65D4BE" : "#009983",
      logoPercent: 84 + (n % 5) * 2,
    });
    const { plan } = reviseName(initialPlan(brief), brief, 0.9, 17 + (n % 7) * 3);
    const offset = (lower ? 0.15 : -0.15) * plan.document.height;
    for (const el of plan.elements) {
      if (el.type === "text") el.y += offset;
      if (el.type === "path")
        for (const point of el.points) {
          point.y += offset;
          point.in[1] += offset;
          point.out[1] += offset;
        }
    }
    const data = renderLocal(plan, [400]).images.get(400);
    writeFileSync(join(target, String(n + 1).padStart(2, "0") + ".png"), data, { flag: "wx", mode: 0o600 });
  }
}
