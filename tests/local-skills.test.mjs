import test from "node:test";
import assert from "node:assert/strict";
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import { BriefSchema } from "../dist/src/brief.js";
import { initialPlan } from "../dist/src/design.js";
import { renderLocal } from "../dist/src/render.js";
import { Catalog } from "../dist/src/catalog/catalog.js";
import { references } from "../dist/src/catalog/chat.js";
import { LocalSkillSession } from "../dist/src/catalog/local-study.js";
import { reviewSet } from "../dist/src/catalog/review-sheet.js";
import { SkillShelf } from "../dist/src/catalog/lab.js";
import { bundleKey, scratch } from "../scripts/workspace.mjs";
import { prepareReferences } from "../scripts/chat-workspace.mjs";
import { layoutFixtures, skillFixtures } from "../scripts/skill-fixtures.mjs";

const prep = { action: "prepare", category: "dental_clinic", kind: "wall" };
const approved = [1, 2, 3, 4, 5, 6];
const text = (dir, name) => readFileSync(join(dir, name), "utf8");
const getCode = (dir, file) => Number(/(?:검토|저장)번호 (\d{6})/.exec(text(dir, file))?.[1]);
const scratchRoot = scratch("local-study-tests");
const temp = () => mkdtempSync(join(scratchRoot, "test-"));
const original = temp();
skillFixtures(original, 7);

function situation(n = 6) {
  const home = temp();
  prepareReferences(home);
  const library = join(home, "References"),
    folder = join(library, "치과");
  for (const name of readdirSync(original).sort().slice(0, n))
    copyFileSync(join(original, name), join(folder, name));
  prepareReferences(home);
  const session = new LocalSkillSession(library);
  const begin = async () => {
    const ready = await session.invoke(prep);
    const dir = join(library, ready.folder);
    const code = getCode(dir, "목록.txt");
    return { ready, dir, code, study: { action: "study", code, approved } };
  };
  return { home, library, folder, session, begin };
}

test("내 자료 검토 → 확인한 여섯 장 분석 → 두 항목만 로컬 저장 및 재검증", async () => {
  const { folder, session, begin } = situation(7);
  const before = bundleKey(folder);
  const { ready, dir, code, study } = await begin();
  assert.equal(ready.stage, "review");
  assert.equal(PNG.sync.read(readFileSync(join(dir, "검토표-01.png"))).width, 1320);
  assert(!existsSync(join(dir, "library.sqlite")));
  assert(!JSON.stringify(ready).includes(String(code)));
  const candidate = await session.invoke(study);
  assert.equal(candidate.stage, "candidate");
  assert.equal(candidate.published, false);
  assert(!existsSync(join(dir, "DesignSkills")));
  const review = text(dir, "후보.txt");
  assert.match(review, /다른 그림들과 가장 비슷한 예는 [1235]번/);
  assert.match(review, /두 배치를 따로 확인할 그림이 부족/);
  assert.doesNotMatch(review, /7번/);
  // The README shows these two retained rules and the held-out exception.
  assert.match(review, /상호 너비.*\r?\n +분석 4\/4건 일치 +별도 확인 2\/2건 일치/);
  assert.match(review, /배경 밝기.*\r?\n +분석 4\/4건 일치 +별도 확인 2\/2건 일치/);
  assert.match(
    review,
    /주요 색상 계열.*값이 다른 그림 +6번 +미확인 +없음\r?\n +분석 4\/4건 일치 +별도 확인 1\/2건 일치/
  );
  const pin = getCode(dir, "후보.txt");
  assert.notEqual(pin, code);
  const save = { action: "save", code: pin, keys: ["width", "tone"] };
  await assert.rejects(session.invoke({ ...save, keys: ["width", "width"] }), /저장 가능/);
  await assert.rejects(session.invoke({ ...save, keys: ["palette"] }), /저장 가능/);
  const done = await session.invoke(save);
  assert.equal(done.stage, "saved");
  assert(!done.applied && !done.installed && !done.productionApproved);
  for (const msg of [ready, candidate, done]) {
    const json = JSON.stringify(msg);
    assert.doesNotMatch(json, /검증용-|치과|\.png|\.sqlite|data:image|[A-F0-9]{16}|\d+%/i);
    assert(!json.includes(String(pin)) && !json.includes(dir));
  }
  assert.match(text(dir, "내-디자인-스킬.txt"), /내가 고른 디자인 스킬/);
  assert.doesNotMatch(text(dir, "내-디자인-스킬.txt"), /방금 만든|비교해 줘/);
  const db = new Catalog(dir);
  try {
    const items = db.entries();
    assert.equal(items.length, 6);
    assert(items.every((item) => item.source === "local" && item.review.allowLearning && item.review.verified));
    assert.equal(db.page({ category: "dental_clinic", kind: "wall", tone: "light" }).filtered, 6);
    const shelf = new SkillShelf(db, true);
    const [active] = shelf.active();
    assert(active.valid);
    const loaded = shelf.load(active.id);
    assert.deepEqual(
      loaded.rules.map((r) => r.key),
      save.keys
    );
    const md = text(loaded.dir, "SKILL.md");
    assert.match(md, /배경 밝기/);
    assert.doesNotMatch(md, /검증용|연습치과|\.png|간판공방/);
    assert.doesNotMatch(md + text(loaded.dir, "rules.json"), /검토표에서 함께 볼 그림|representative|comparisons/);
    appendFileSync(join(loaded.dir, "rules.json"), "!");
    assert.throws(() => shelf.load(active.id), /근거/);
  } finally {
    db.close();
  }
  await assert.rejects(session.invoke(save), /해당 단계/);
  assert.equal(bundleKey(folder), before);
});

test("두 배치를 섞은 한글 PNG 32건에서 공통 로고와 다른 배경을 검토표 번호로만 대조한다", async () => {
  const { folder, session, begin } = situation(0);
  layoutFixtures(folder);
  for (const n of [11, 22]) {
    const original = readFileSync(join(folder, n + ".png"));
    const example = readFileSync("docs/evidence/skill-research/layout-" + n + ".png");
    assert.deepEqual(PNG.sync.read(original).data, PNG.sync.read(example).data);
  }
  const before = bundleKey(folder);
  const { dir, study } = await begin();
  const response = await session.invoke({ ...study, approved: Array.from({ length: 32 }, (_, i) => i + 1) });
  assert.equal(response.stage, "candidate");
  assert.doesNotMatch(JSON.stringify(response), /배치|배경|로고|[0-9]번|#[0-9a-f]{6}|\.png/i);
  const report = text(dir, "후보.txt");
  const representatives = [...report.matchAll(/배치 [12] +대표 (\d+)번 +분석 (\d+)건 +별도 확인 (\d+)건/g)];
  assert.equal(representatives.length, 2);
  assert.notEqual(Number(representatives[0][1]) % 2, Number(representatives[1][1]) % 2);
  assert.equal(
    representatives.reduce((n, m) => n + Number(m[2]), 0),
    24
  );
  assert.equal(
    representatives.reduce((n, m) => n + Number(m[3]), 0),
    8
  );
  assert.match(report, /로고 위치 +공통/);
  assert.match(report, /배경 밝기 +차이/);
  assert.match(report, /배치 [12] +어두운 배경/);
  assert.match(report, /배치 [12] +밝은 배경/);
  assert.match(report, /반복 색상 조합 +차이/);
  const db = new Catalog(dir);
  try {
    const rows = db.entries();
    assert.equal(rows.length, 32);
    for (const { file, observed, review } of rows) {
      const lower = Number.parseInt(file, 10) % 2 === 0;
      assert.equal(review.title[1] + review.title[3] / 2 > 0.5, lower);
      assert.equal(review.logo, "left");
      assert.equal(observed.colors.accent, lower ? "#65D4BE" : "#009983");
    }
  } finally {
    db.close();
  }
  const save = { action: "save", code: getCode(dir, "후보.txt"), keys: ["tone"] };
  await assert.rejects(session.invoke(save), /저장 가능/);
  assert(!existsSync(join(dir, "DesignSkills")));
  assert.equal((await session.invoke({ ...save, keys: ["logo"] })).stage, "saved");
  assert.doesNotMatch(text(dir, "내-디자인-스킬.txt"), /배경 밝기|배치 1|배치 2/);
  assert.equal(bundleKey(folder), before);
});

test("네 업종의 400·1200·2400px PNG에서 글자 경계, 실제 회색 면과 유채색 면을 구별한다", () => {
  const names = {
    dental_clinic: "시범가람치과",
    academy: "예시국어학원",
    hospital: "푸른연습병원",
    shop: "실험상점",
  };
  for (const [category, businessName] of Object.entries(names)) {
    for (const accent of ["#111111", "#777777", "#DC614A"]) {
      const brief = BriefSchema.parse({
        category,
        businessName,
        productionWidthMm: 4000,
        productionHeightMm: 900,
        primary: "#111111",
        accent,
      });
      const { images } = renderLocal(initialPlan(brief), [400, 1200, 2400]);
      for (const [width, data] of images) {
        const dir = temp();
        writeFileSync(join(dir, "시험.png"), data, { flag: "wx" });
        const { cards } = reviewSet(dir, { source: "local", category, kind: "wall" }, []);
        assert.equal(cards.length, 1);
        assert.equal(
          cards[0].board.observed.colors.accent,
          accent === brief.primary ? null : accent,
          category + " " + width
        );
      }
    }
  }
});

test("연습 중복, 같은 그림과 손상된 PNG를 제외하며 5건 미만에는 번호를 내지 않는다", async () => {
  const { folder, begin, session } = situation(4);
  copyFileSync(join(folder, "검증용-1.png"), join(folder, "사본.png"));
  const demo = (await references({ category: "dental_clinic", take: 1, includePreview: true })).chatImages[0];
  writeFileSync(join(folder, "이름 바꿈.png"), demo);
  writeFileSync(join(folder, "잘린.png"), demo.subarray(0, 200));
  const fake = Buffer.from(demo);
  fake.writeUInt32BE(100_000, 16);
  writeFileSync(join(folder, "초대형.png"), fake);
  const { dir, ready, code } = await begin();
  assert.equal(ready.stage, "insufficient");
  assert(Number.isNaN(code));
  assert.match(text(dir, "목록.txt"), /내장 연습 자료와 중복/);
  assert.match(text(dir, "목록.txt"), /중복 추정/);
  assert.match(text(dir, "목록.txt"), /잘린 PNG/);
  await assert.rejects(session.invoke({ action: "study", code: 123456, approved }), /해당 단계/);
  assert(!existsSync(join(dir, "library.sqlite")));
});
test("경로 입력, 세션 혼동, 번호 추측, 중복·없는 카드와 취소한 검토를 거부한다", async () => {
  const { folder, session, begin, library } = situation();
  for (const input of [
    { ...prep, path: folder },
    { ...prep, category: "../치과" },
    { ...prep, approved },
    { action: "prepare", category: "shop" },
  ]) {
    await assert.rejects(session.invoke(input), /단계별/);
  }
  const { dir, study, code } = await begin();
  await assert.rejects(session.invoke(prep), /이미 검토/);
  await assert.rejects(new LocalSkillSession(library).invoke(study), /해당 단계/);
  for (const bad of [
    [1, 2],
    [1, 2, 3, 4, 4],
    [1, 2, 3, 4, 8],
  ]) {
    await assert.rejects(session.invoke({ ...study, approved: bad }), /5건|중복/);
  }
  for (let i = 0; i < 3; i++)
    await assert.rejects(session.invoke({ ...study, code: code === 111111 ? 111112 : 111111 }), /번호/);
  await assert.rejects(session.invoke(study), /해당 단계/);
  assert(!existsSync(join(dir, "library.sqlite")));
  const next = await begin();
  await session.invoke({ action: "cancel" });
  await assert.rejects(session.invoke(next.study), /해당 단계/);
  assert(existsSync(join(next.dir, "목록.txt")));
});
test("원본 사본·검토표·후보·DB가 교체되면 이후 단계 중단", async () => {
  for (const file of ["검증용-1.png", "검토표-01.png", "후보.txt", "library.sqlite"]) {
    const { folder, session, begin } = situation();
    const { dir, study } = await begin();
    const later = !file.endsWith(".png");
    if (later) await session.invoke(study);
    const cmd = later ? { action: "save", code: getCode(dir, "후보.txt"), keys: ["width"] } : study;
    appendFileSync(join(file.startsWith("검증용") ? folder : dir, file), "!");
    await assert.rejects(session.invoke(cmd), /바뀌/);
    assert(!existsSync(join(dir, "DesignSkills")));
  }
});
test("작업실 폴더 바로 아래의 일반 PNG만 처리하고 링크를 거부한다", async () => {
  const parent = temp(),
    other = temp();
  symlinkSync(other, join(parent, "References"), "dir");
  assert.throws(() => prepareReferences(parent), /일반 폴더/);
  assert.deepEqual(readdirSync(other), []);
  const { folder, session } = situation(0);
  mkdirSync(join(folder, "숨은자료"));
  copyFileSync(join(original, "검증용-1.png"), join(folder, "숨은자료", "1.png"));
  writeFileSync(join(folder, "sample.ai"), "not an input");
  await assert.rejects(session.invoke(prep), /하위 폴더/);
  symlinkSync(join(original, "검증용-1.png"), join(folder, "external.PNG"));
  await assert.rejects(session.invoke(prep), /링크/);
  const two = situation(0);
  linkSync(join(original, "검증용-2.png"), join(two.folder, "copy.png"));
  await assert.rejects(two.session.invoke(prep), /링크/);
});
