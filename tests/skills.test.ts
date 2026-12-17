import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { hash } from "../src/checkpoint.js";
import { extract } from "../src/reference.js";
import { proposeSkillDrafts, SkillDraftSchema } from "../src/skills.js";

const source = JSON.parse(readFileSync("fixtures/references.json", "utf8"))[0];
const recorded = (width: number) => {
  const example = structuredClone(source);
  example.id = "fixture-" + width;
  const label = example.layers[0].items[0];
  label.uuid = "fixture-name";
  label.bounds[2] = width;
  const reference = extract(example);
  const review = {
    referenceId: reference.id,
    sourceSha256: hash(JSON.stringify(example)),
    category: "dental_clinic",
    businessNameUuid: label.uuid,
    useForAnalysis: true,
    confirmedRole: "business_name",
    reviewed: true,
  };
  return { reference, review };
};
const data = [recorded(600), recorded(650), recorded(700)];
test("실제 규칙 경로에 합성 사례가 들어가도 건수와 근거에서 제외", () => {
  const result = proposeSkillDrafts(data);
  assert.equal(result.counts.wrongSource, 3);
  assert.equal(result.counts.eligible, 0);
  assert.deepEqual(result.drafts, []);
});
test("합성 검증 모드의 분포만 생성하고 원문·전화번호를 저장하거나 규칙을 적용하지 않음", () => {
  const result = proposeSkillDrafts([...data, data[0]!], "simulation");
  assert.equal(result.counts.duplicate, 1);
  const draft = result.drafts[0]!;
  assert.equal(draft.width.median, 650 / 1120);
  assert.equal(draft.sampleCount, 3);
  assert.equal(draft.state, "simulation");
  assert(!JSON.stringify(draft).includes("예시미소치과"));
  assert.throws(() => SkillDraftSchema.parse({ ...draft, applied: true }));
  assert.throws(() => SkillDraftSchema.parse({ ...draft, sampleCount: 2 }));
  assert.throws(() => SkillDraftSchema.parse({ ...draft, width: { min: 0.8, median: 0.7, max: 0.9 } }));
});
test("자동 추정한 역할, 미동의 자료, 다른 객체, 중복 증거만으로 후보를 만들지 않음", () => {
  const a = data[0]!;
  const result = proposeSkillDrafts(
    [
      { reference: a.reference },
      { ...a, review: { ...a.review, useForAnalysis: false } },
      { ...a, review: { ...a.review, businessNameUuid: "missing" } },
      a,
      a,
      a,
    ],
    "simulation"
  );
  assert.deepEqual(result.counts, {
    unreviewed: 2,
    wrongSource: 0,
    noMeasuredTitle: 1,
    duplicate: 2,
    eligible: 1,
  });
  assert.deepEqual(result.drafts, []);
});
test("실기 형식의 모의 레코드도 원본 해시와 검토 근거가 일치해야 대기 후보에 포함", () => {
  const cases = data.map(({ reference, review }) => ({
    reference: { ...reference, provenance: "illustrator" as const, originalArtworkSha256: review.sourceSha256 },
    review,
  }));
  const generated = { ...cases[0]!, reference: { ...cases[0]!.reference, originalArtworkSha256: undefined } };
  const altered = { ...cases[1]!, review: { ...cases[1]!.review, sourceSha256: hash("unrelated") } };
  const result = proposeSkillDrafts([generated, altered, ...cases]);
  assert.equal(result.counts.wrongSource, 1);
  assert.equal(result.counts.unreviewed, 1);
  assert.equal(result.drafts[0]?.state, "awaiting-review");
  assert.equal(result.drafts[0]?.applied, false);
  assert(!JSON.stringify(result).includes("예시미소치과"));
});
