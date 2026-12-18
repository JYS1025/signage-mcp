import type { Brief } from "../brief.js";
import { initialPlan, reviseName } from "../design.js";
import { observe, lettering } from "../quality.js";
import { renderLocal } from "../render.js";
import { nativeJob } from "../native.js";

// Exactly the same compiler, fit and safety checks for a manual plan and a recalled proposal.
export function buildDraft(brief: Brief, version: "v001" | "v002") {
  const first = initialPlan(brief),
    out = renderLocal(first, [1200]);
  const layout = lettering(brief, observe(out.images.get(1200)!, 1200, brief, out.inspection));
  const plan = version === "v001" ? first : reviseName(first, brief, layout.fraction, layout.tracking).plan;
  nativeJob(brief, plan, version);
  return {
    brief,
    plan,
    version,
    tracking: layout.tracking,
    preview: () => (plan === first ? out : renderLocal(plan, [1200])).images.get(1200)!,
  };
}
export type Draft = ReturnType<typeof buildDraft>;
