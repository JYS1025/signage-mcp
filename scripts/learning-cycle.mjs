// This harness only receives a new isolated test home seeded by skillFixtures and a synthetic client.
// Approval numbers are read solely from those test outputs. Never use this helper on an installation.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import { fileHash } from "./workspace.mjs";

export const request = (index, logoPercent = 100) => ({
  category: "dental_clinic",
  businessName: ["새빛", "보라", "꿈결", "가을", "하얀", "여름"][index] + "연습치과",
  productionWidthMm: 4000,
  productionHeightMm: 900,
  logoPercent,
});
export async function learningCycle({ root, guide, send, restart = async () => {} }) {
  const preview = (folder, name) => join(root, folder, name);
  const file = (result, name) => readFileSync(preview(result.folder, name + ".txt"), "utf8");
  const pin = (result, name) => Number(/번호 (\d{6})/.exec(file(result, name))[1]);
  const draft = (i, v = 100, code) =>
    send(
      "signage_plan_new",
      { form: request(i, v), ...(code ? { memoryCode: code } : {}) },
      code
        ? "제안번호 " + code + ". 이대로 변경안만 만들어 줘."
        : v === 100
          ? request(i).businessName + " 벽면 간판 4000 × 900mm 시안만 만들어 줘."
          : "같은 시안에서 로고 크기만 " + v + "%로 바꿔 줘."
    );
  const memory = async (input, question) => {
    const data = await send("signage_memory", input, question);
    assert.doesNotMatch(
      JSON.stringify(data),
      /연습치과|data:image|검증용-|번호 \d{6}|%|\.sqlite|\.png|[a-f0-9]{32}/i
    );
    assert(!data.applied);
    return data;
  };
  const target = { source: "draft", kind: "wall" };
  const suggest = (localPreview = false) =>
    memory(
      { action: "suggest", ...target, guide, localPreview },
      "치과 벽면 간판이야. " +
        guide +
        " 시각 항목도 비교해서 이전 경험을 참고해 줘." +
        (localPreview ? " 비교 그림은 내 컴퓨터에만 만들어 줘." : "")
    );
  async function feedback(decision) {
    const result = await memory(
      {
        action: "review",
        ...target,
        decision,
        reason: "balance",
        ...(decision === "accept" ? { preferred: "after" } : {}),
      },
      "치과 벽면 간판이야. " +
        (decision === "accept" ? "균형이 이전보다 수정안이 더 좋아서 " : "균형 때문에 이 수정을 ") +
        (decision === "accept" ? "채택" : "반려") +
        "했어. 기록표를 만들어 줘."
    );
    assert.equal(result.stage, "review");
    if (decision === "accept") assert.match(file(result, "기록표"), /수정안 선호/);
    const code = pin(result, "기록표");
    assert(!JSON.stringify(result).includes(String(code)));
    const saved = await memory({ action: "remember", code }, "기록번호 " + code + ". 이번 판단을 기록해 줘.");
    assert.equal(saved.stage, "remembered");
    return file(result, "기록표");
  }
  for (let i = 0; i < 3; i++) {
    await draft(i);
    if (i === 2) assert.equal((await suggest()).stage, "held");
    await draft(i, 90 + i);
    const text = await feedback("accept");
    assert(text.includes("100% → " + (90 + i) + "%"));
    if (i === 1) assert.match(text, /자동 맞춤으로 자간 26 → 12/);
    await restart();
  }
  await draft(3);
  const answer = await suggest(true);
  const proof = file(answer, "추천");
  assert.equal(answer.stage, "suggestion");
  assert.match(proof, /비슷함 +정보 위계/);
  assert.match(proof, /상호 너비 +기준 .+현재 .+%/);
  assert.match(proof, /100% → 91%/);
  const paths = ["변경전.png", "변경후.png"].map((name) => preview(answer.folder, name));
  const [a, b] = paths.map((p) => PNG.sync.read(readFileSync(p)));
  assert.equal(a.width, 1200);
  assert.equal(b.width, 1200);
  assert(!a.data.equals(b.data));
  const plan = await draft(3, 100, pin(answer, "추천"));
  assert(plan.ticket && plan.needsIllustrator && plan.actions.some((x) => x.includes("100% → 91%")));
  await feedback("reject");
  await restart();
  await draft(4);
  const stopped = await suggest();
  assert.equal(stopped.stage, "held");
  assert.match(file(stopped, "추천"), /반려한 예/);
  const history = await memory({ action: "history" }, "참고 중인 학습 이력을 확인할게.");
  const row = Number(/(\d+)행 [^\r\n]*반려/u.exec(file(history, "이력"))[1]);
  const code = pin(history, "이력");
  const withdrawn = await memory(
    { action: "withdraw", code, row },
    "철회번호 " + code + ". " + row + "행을 철회해 줘."
  );
  assert.equal(withdrawn.stage, "withdrawn");
  await restart();
  await draft(4);
  const restored = await suggest();
  assert.equal(restored.stage, "suggestion", file(restored, "추천").replace(/\d{6}/g, "******"));
  await memory({ action: "cancel" }, "학습 검토만 취소해 줘.");
  return {
    confirmed: 3,
    heldAtTwo: true,
    guideCompared: true,
    proposedLogoPercent: 91,
    automaticTrackingExcluded: true,
    thumbnailHeightPx: /160px 상호 높이 +(\d+)px → (\d+)px/.exec(proof).slice(1).map(Number),
    beforeAfterSHA256: paths.map(fileHash),
    rejectionBlocked: true,
    withdrawalRestored: true,
    applied: false,
  };
}
