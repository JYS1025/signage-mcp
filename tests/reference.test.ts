import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { extract, signature, buildIndex, searchIndex } from "../src/reference.js";
import { example, parseKorean } from "../src/brief.js";
import { renderLocal } from "../src/render.js";
import { initialPlan, reviseName } from "../src/design.js";
import { stageFolder } from "../src/staging.js";
import { hash } from "../src/checkpoint.js";

const fixtures = JSON.parse(readFileSync("fixtures/references.json", "utf8"));
const brief = parseKorean(example);
const plan = initialPlan(brief);
const images = renderLocal(plan).images;
const preview = images.get(400)!;

test("합성 레이어·그룹 전체와 색의 원시 수치를 보존하고 추정 근거를 구분", () => {
  const sample = extract(fixtures[0]);
  assert.deepEqual(sample.observed.elements[2]!.path, ["벡터", "로고", "심볼"]);
  assert.deepEqual(sample.observed.elements[3]!.normalizedBounds, [0, 0, 1, 1]);
  assert.equal(sample.estimated.nameLength, 6);
  assert.equal(sample.estimated.hasLogo, true);
  assert.equal(sample.category, "dental_clinic");
  assert.equal(sample.categoryBasis, "heuristic");
  assert.equal(sample.eligibleForStyleLearning, false);
  const academy = extract(fixtures[1]);
  assert.equal(academy.observed.physicalMm, null);
  assert.equal(academy.category, "academy");
  assert.deepEqual(academy.observed.colors, [
    { type: "cmyk", c: 75, m: 37, y: 12, k: 4 },
    { type: "spot", spot: "TEST", tint: 65 },
  ]);
  assert.equal(academy.estimated.roles[1]!.role, "phone");
  const outlines = extract(fixtures[2]);
  assert.equal(outlines.review, "no-readable-text");
  assert.equal(outlines.categoryBasis, "declared");
  assert.equal(outlines.estimated.nameLength, null);
  assert.equal(outlines.observed.textFrames, 0);
});

test("truncated, 카운트 누락, 과도한 깊이, 부정확한 미리보기 차단, 5000개 이상 순회", () => {
  assert.throws(() => extract({ ...fixtures[0], truncated: true }));
  assert.throws(() => extract({ ...fixtures[0], declaredCount: 3 }), /객체 수/);
  let branch: unknown = { name: "root" };
  for (let i = 0; i < 130; i++) branch = { name: "deep", layers: [branch] };
  assert.throws(() => extract({ ...fixtures[0], layers: [branch] }), /한도/);
  const items = Array.from({ length: 5103 }, (_, i) => ({ name: "edge" + i, type: "PathItem" }));
  assert.equal(
    extract({ ...fixtures[0], layers: [{ name: "L", items }], declaredCount: items.length }).observed.elements
      .length,
    5103
  );
  assert.throws(() => signature(images.get(1200)!));
  assert.throws(() => extract(fixtures[0], [1, 2, 3]));
});

test("SQLite 색인 저장·재검색, 별도 PNG 질의, 변조 차단 및 규칙 미채택", (t) => {
  const temp = mkdtempSync(join(tmpdir(), "refs-"));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const visual = signature(preview);
  const entries = [extract(fixtures[0], visual), extract(fixtures[1]), extract(fixtures[2])];
  const result = buildIndex(entries, brief, temp);
  assert.deepEqual(
    result.matches.map((r) => r.id),
    ["dental-vector-test", "dental-outline-test", "academy-type-test"]
  );
  assert.equal(result.matches[0]!.components.visual, null);
  assert.deepEqual(result.styleRules, []);
  assert.equal(result.automaticApplication, false);
  const next = renderLocal(reviseName(plan, brief, 1, 26).plan).images.get(400)!;
  const v = signature(next);
  assert.notDeepEqual(v, visual);
  const queried = searchIndex(result.dir, brief, v);
  assert(queried.matches[0]!.components.visual! > 0);
  assert.equal(queried.matches[1]!.components.visual, null);
  assert.throws(() => buildIndex([...entries, entries[0]!], brief, temp), /UNIQUE/);
  const db = new DatabaseSync(join(result.dir, "references.sqlite"));
  try {
    db.exec("UPDATE reference SET data='{}'");
  } finally {
    db.close();
  }
  assert.throws(() => searchIndex(result.dir, brief), /해시/);
});

test("자료 준비는 명시적 폴더 안의 허용된 파일만 복사하고 원본·심볼릭 링크를 보호", async (t) => {
  const temp = mkdtempSync(join(tmpdir(), "간판 자료-"));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const source = join(temp, "source"),
    parent = join(temp, "copies");
  mkdirSync(join(source, "한글"), { recursive: true });
  const original = join(source, "한글", "예제.PNG");
  writeFileSync(original, preview);
  writeFileSync(join(source, ".hidden.png"), preview);
  writeFileSync(join(source, "skip.txt"), "unrelated");
  if (process.platform !== "win32") {
    symlinkSync(original, join(source, "link.png"));
    symlinkSync(source, join(source, "loop"));
  }
  await assert.rejects(stageFolder(source, join(source, "bad")), /원본/);
  await assert.rejects(stageFolder("\\\\network\\share", parent), /로컬/);
  const a = await stageFolder(source, parent);
  const c = await stageFolder(source, parent);
  assert.notEqual(a.dir, c.dir);
  assert.equal(a.count, 1);
  assert.equal(a.analysisPerformed, false);
  assert.equal(a.skippedLinks, process.platform === "win32" ? 0 : 2);
  const data = JSON.parse(readFileSync(join(a.dir, "manifest.json"), "utf8"));
  assert.equal(data.externalTransfer, false);
  assert.equal(data.files[0].sha256, hash(preview));
  assert.equal(data.files[0].state, "preview-only");
  assert.equal(readFileSync(join(a.dir, data.files[0].copy)).compare(preview), 0);
  assert.equal(readFileSync(original).compare(preview), 0);
});
