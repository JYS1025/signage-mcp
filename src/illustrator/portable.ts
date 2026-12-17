import { parseKorean, example } from "../brief.js";
import { initialPlan } from "../design.js";
import { nativeJob } from "../native.js";
import { compose } from "./script.js";

// Keep the lesson identical to the synthetic sign shown by the offline companion.
export function lesson() {
  const brief = { ...parseKorean(example), phone: "02-0000-0000" };
  const job = nativeJob(brief, initialPlan(brief), "v001");
  return compose({ op: "lesson", job });
}
export function selectionMenu() {
  return compose({ op: "menu" });
}
