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
