// Controlled preference reversal. The same eight drawings and scale changes are compared twice,
// once with each opposing preference. No customer work or imported state is read by this test.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { MemorySession } from "../dist/src/learning/memory.js";
import { Journal } from "../dist/src/learning/journal.js";
import { SignageSession } from "../dist/src/illustrator/session.js";
import { scratch } from "./workspace.mjs";
const names = ["새빛", "보라", "꿈결", "가을", "하얀", "여름", "정원", "잔디", "봄날"];
const form = (i, logoPercent) => ({
  category: "dental_clinic",
  businessName: names[i] + "연습치과",
  productionWidthMm: 4000,
  productionHeightMm: 900,
  logoPercent,
});
const scope = { source: "draft", kind: "wall" };
const settings = [90, 91, 92, 109, 110, 89, 108, 93];
const pin = (text) => Number(/번호 (\d{6})/.exec(text)[1]);
export async function compareLearning(model, smaller) {
  const root = join(scratch("compare-order"), "References");
  mkdirSync(root);
  const session = () => new SignageSession({}, false, undefined, new MemorySession(root, model));
  const read = (r, f) => readFileSync(join(root, r.folder, f + ".txt"), "utf8");
  const ledger = new Journal(root);
  for (const [i, value] of settings.entries()) {
    const s = session(),
      accept = value < 100 === smaller;
    for (const n of [100, value]) await s.invoke("signage_plan_new", { form: form(i, n) });
    const r = await s.learn({
      action: "review",
      ...scope,
      decision: accept ? "accept" : "reject",
      preferred: accept ? "after" : "before",
      reason: "balance",
    });
    const text = read(r, "기록표");
    assert(text.includes(accept ? "수정안 선호" : "이전 안 선호"));
    await s.learn({ action: "remember", code: pin(text) });
  }
  const stored = ledger.read().live;
  assert(stored.length === 8 && stored.every((r) => r.value.pair?.delta.length === 11));
  async function outcome() {
    const s = session();
    await s.invoke("signage_plan_new", { form: form(8, 100) });
    const proposal = await s.learn({ ...scope, action: "suggest" });
    const text = read(proposal, "추천");
    assert.equal(proposal.stage, "suggestion", text.replace(/\d{6}/g, "******"));
    const fit = /맞힌 수 (\d+)\/(\d+)/.exec(text);
    const confirmed = await s.invoke("signage_plan_new", { form: form(8, 100), memoryCode: pin(text) });
    const value = Number(/100% → (\d+)%/.exec(confirmed.actions.join(" "))[1]);
    assert.equal(value < 100, smaller);
    assert(settings.includes(value));
    return { logoPercent: value, leaveOneOut: fit ? fit[1] + "/" + fit[2] : null };
  }
  const trained = await outcome();
  assert.equal(trained.leaveOneOut, "8/8");
  // Withdrawing three negative examples removes enough pairwise evidence to disable
  // the ranker. The ordinary median rule still has at least three accepted examples.
  for (const row of stored.filter((e) => e.value.decision === "reject").slice(0, 3)) {
    const s = session(),
      r = await s.learn({ action: "history" });
    await s.learn({ action: "withdraw", row: row.row, code: pin(read(r, "이력")) });
  }
  const withdrawn = await outcome();
  assert.equal(withdrawn.leaveOneOut, null);
  assert.equal(withdrawn.logoPercent, smaller ? 91 : 109);
  return { syntheticPreference: smaller ? "smaller" : "larger", orders: 8, trained, withdrawn };
}
