import { type Brief, BriefSchema } from "../brief.js";
import { hash } from "../checkpoint.js";
import { initialPlan, reviseName } from "../design.js";
import { renderLocal } from "../render.js";
import type { Catalog } from "./catalog.js";
import { review, type Board } from "./features.js";

// All examples are constructed from the same vector engine. They can exercise the lab but cannot be published.
const samples: Record<Brief["category"], string[]> = {
  dental_clinic: [
    "서울바른치과",
    "라온미소치과",
    "맑은하늘치과",
    "바른나무치과",
    "늘푸른솔치과",
    "한빛가족치과",
    "온유우리치과",
    "마음튼튼치과",
  ],
  academy: ["바른수학학원", "하늘영어학원", "푸른미술학원", "새봄입시학원", "배움독서학원", "두빛과학학원"],
  hospital: ["한마음병원", "우리들내과", "햇살의원"],
  shop: ["초록문구", "나무카페", "오후상점"],
};
export async function seedSamples(catalog: Catalog, inspect: (png: Buffer, name: string) => Promise<Board>) {
  let added = 0;
  for (const k of BriefSchema.shape.category.options) {
    const palette = {
      dental_clinic: ["#FFFFFF", "#112F54", "#009D99"],
      academy: ["#FFF9EF", "#343461", "#C0591E"],
      hospital: ["#FFFFFF", "#024B56", "#258966"],
      shop: ["#183F35", "#FFF8DA", "#FFBC70"],
    } as const;
    for (const [index, businessName] of samples[k].entries()) {
      const secondary = index >= (k === "dental_clinic" ? 5 : k === "academy" ? 4 : 2);
      const alt = {
        dental_clinic: ["#113253", "#FFFDF9", "#7DE0CC"],
        academy: ["#41305A", "#FFFBED", "#FEBA58"],
        hospital: ["#143A4C", "#FFFFFF", "#8DE6C5"],
        shop: ["#FBF1DE", "#552E24", "#AD4833"],
      } as const;
      const [background, primary, accent] = secondary ? alt[k] : palette[k];
      const b = BriefSchema.parse({
        category: k,
        businessName,
        productionWidthMm: 3850 + index * 65,
        productionHeightMm: 900,
        background,
        primary,
        accent,
        logoPercent: 85 + (index % 4) * 4,
      });
      const plan = reviseName(initialPlan(b), b, (92 + (index % 4)) / 100, 18 + (index % 3) * 8).plan;
      const rendering = renderLocal(plan, [1200]);
      const data = rendering.images.get(1200)!;
      const sha = hash(data);
      if (catalog.hasFile("demo", sha)) continue;
      const title = rendering.inspection.items.find((i) => i.name === "business_name")!.bounds;
      const { widthPt: w, heightPt: h } = rendering.inspection;
      const name = "연습-" + businessName + ".png";
      const board = await inspect(data, name);
      const meta = review.parse({
        category: k,
        kind: secondary ? "channel" : "wall",
        mood: secondary ? "calm" : k === "academy" ? "friendly" : "clean",
        logo: "left",
        nameLength: businessName.length,
        title: [title.x / w, title.y / h, title.width / w, title.height / h],
        tags: ["연습", ...board.estimated.tags],
        verified: true,
        allowLearning: false,
      });
      catalog.transaction(() => catalog.add("demo", name, "png", sha, [board], meta));
      added++;
    }
  }
  return { added };
}
