import test from "node:test";
import assert from "node:assert/strict";
import {
  appendFileSync,
  existsSync,
  linkSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import { scratch } from "../scripts/workspace.mjs";
import { prepareReferences } from "../scripts/chat-workspace.mjs";
import { skillFixtures } from "../scripts/skill-fixtures.mjs";
import { request } from "../scripts/learning-cycle.mjs";
import { tokenizer } from "../scripts/prepare-vision.mjs";
import { pixels, normalize, similarity, modelAsset, openVision } from "../dist/src/learning/vision.js";
import { interpret, studyPictures } from "../dist/src/learning/visual-study.js";
import { LocalSkillSession } from "../dist/src/catalog/local-study.js";
import { Journal } from "../dist/src/learning/journal.js";
import { MemorySession } from "../dist/src/learning/memory.js";
import { verifyGuide } from "../dist/src/learning/guide.js";
import { SignageSession } from "../dist/src/illustrator/session.js";

const home = scratch("sign-vision");
const temp = () => mkdtempSync(join(home, "case-"));
const seed = temp();
skillFixtures(seed, 7);
const image = readFileSync(join(seed, "검증용-1.png"));
const fixed = { validPalette: true, tint: "blue", inkFraction: 0.2 };
const ground = { observed: fixed, title: [0.2, 0.2, 0.7, 0.48], logo: "left" };
const margins = { emphasis: 0.02, simplicity: 0.02, temperature: 0.03, variety: 0.008 };
const vector = (n) => Array.from({ length: 512 }, (_, i) => Number(i === n));
const fake = {
  async encode() {
    return { vector: vector(0), margins };
  },
};
const ok = { simplicity: 0, emphasis: 0, temperature: 0, variety: 0 };
const uncertain = { simplicity: null, emphasis: null, temperature: null, variety: null };
test("이미지와 표현의 차이가 작거나 픽셀·외곽선과 충돌하면 근거로 쓰지 않는다", () => {
  assert.deepEqual(interpret(margins, ground, 3), ok);
  assert.deepEqual(
    interpret({ ...margins, emphasis: 0.001, temperature: -1, simplicity: -1, variety: Number.NaN }, ground, 3),
    uncertain
  );
  const opposite = {
    observed: { ...fixed, tint: "red", inkFraction: 0.48 },
    title: [0.5, 0.2, 0.38, 0.4],
    logo: "left",
  };
  assert.deepEqual(interpret(margins, opposite, 10), uncertain);
  assert.deepEqual(
    interpret({ simplicity: -0.02, emphasis: -0.02, temperature: -0.03, variety: -0.04 }, opposite, 10),
    { simplicity: 1, emphasis: 1, temperature: 1, variety: 1 }
  );
  assert.deepEqual(interpret(margins, { ...ground, observed: { ...fixed, validPalette: false } }, 3), uncertain);
});
test("모델 입력은 좌우 끝과 상하 여백을 유지하고 잘못된 텐서와 모델은 거부", async () => {
  const width = 448,
    height = 64,
    data = Buffer.alloc(width * height * 4, 255);
  for (let y = 4; y < height - 4; y++)
    for (let x = 0; x < 10; x++) {
      data[4 * (y * width + x)] = 0;
      data[4 * (y * width + width - 1 - x) + 2] = 0;
    }
  const bytes = PNG.sync.write({ width, height, data });
  const tensor = pixels(bytes),
    center = 112 * 224;
  assert.equal(tensor.length, 3 * 224 * 224);
  assert(
    tensor[0] > 0 && tensor[center] < 0 && tensor[center + 111] > 0 && tensor[2 * 224 * 224 + center + 223] < 0
  );
  assert.throws(() => pixels(Buffer.from("bad")));
  assert.throws(() => normalize(Array(511).fill(1)));
  assert.throws(() => normalize(Array(512).fill(0)));
  assert.equal(similarity(normalize(vector(1)), normalize(vector(1))), 1);
  const path = temp();
  writeFileSync(join(path, "phrases.json"), "{}");
  assert.throws(() => modelAsset(path, "phrases.json"));
  await assert.rejects(openVision(path), /모델/);
  linkSync(join(path, "phrases.json"), join(path, "ort.wasm.bundle.min.mjs"));
  assert.throws(() => modelAsset(path, "ort.wasm.bundle.min.mjs"));
  const encode = tokenizer({
    model: { merges: [], vocab: { "<|startoftext|>": 49406, "<|endoftext|>": 49407, "a</w>": 320 } },
  });
  assert.deepEqual(encode("a"), [49406, 320, 49407]);
  for (const phrase of ["입력", "A", "a b", "a  a", "a!"]) assert.throws(() => encode(phrase));
});
test("시각 대표와 방향은 분석 자료에서만 정하고 검증 반례·미확인을 분리", async () => {
  const sample = (sha, dark = false) => ({
    item: { source: "local", sha, observed: { ...fixed, tint: dark ? "red" : "blue" } },
    confirmed: { ...ground, allowLearning: true, verified: true },
  });
  const train = [sample("1"), sample("2"), sample("3")],
    hold = [sample("4", true), sample("5")];
  const cases = { train, hold, result: { scope: { source: "local" } } };
  const seen = [];
  const study = await studyPictures(
    cases,
    (sha) => {
      seen.push(sha);
      return image;
    },
    {
      async encode() {
        const n = seen.length;
        return {
          vector: vector(n === 3 ? 1 : 0),
          margins: { ...margins, temperature: n === 4 ? -0.1 : n === 5 ? 0.001 : 0.03 },
        };
      },
    }
  );
  assert.deepEqual(seen, ["1", "2", "3", "4", "5"]);
  assert(["1", "2"].includes(study.representative));
  const rule = study.rules.find((x) => x.key === "temperature");
  assert.equal(rule.target, 0);
  assert(!rule.pass);
  assert.deepEqual(rule.different, ["4"]);
  assert.deepEqual(rule.unknown, ["5"]);
  assert.equal(study.rules.find((x) => x.key === "simplicity").pass, true);
  assert.equal(
    await studyPictures(
      { ...cases, hold: [] },
      () => {
        throw Error();
      },
      fake
    ),
    undefined
  );
  assert.equal(
    await studyPictures(
      { ...cases, result: { scope: { source: "demo" } } },
      () => {
        throw Error();
      },
      fake
    ),
    undefined
  );
  cases.train[0].confirmed.allowLearning = false;
  await assert.rejects(studyPictures(cases, () => image, fake));
});
async function prepare(model = fake) {
  const parent = temp();
  prepareReferences(parent);
  const root = join(parent, "References"),
    folder = join(root, "치과");
  for (const f of readdirSync(seed)) writeFileSync(join(folder, f), readFileSync(join(seed, f)));
  const s = new LocalSkillSession(root, model);
  const start = await s.invoke({ action: "prepare", category: "dental_clinic", kind: "wall" });
  const dir = join(root, start.folder);
  const read = (name) => readFileSync(join(dir, name), "utf8");
  const code = (name) => Number(/번호 (\d{6})/.exec(read(name + ".txt"))[1]);
  const analyze = () => s.invoke({ action: "study", approved: [1, 2, 3, 4, 5, 6], code: code("목록") });
  const save = (opts) => s.invoke({ action: "save", code: code("후보"), ...opts });
  return { root, dir, folder, s, read, analyze, save, guide: start.folder };
}
function checkComparisonPrompt(read, folder) {
  const lines = read("내-디자인-스킬.txt").trim().split(/\r?\n/);
  assert.equal(lines.filter((line) => line.includes(folder)).length, 1);
  assert.equal(lines.at(-1), `방금 만든 치과 벽면 간판 시안을 ${folder}에 저장한 규칙과 비교해 줘. 적용하지 마.`);
}
test("승인한 그림만 추론하고 사용자가 선택한 시각 항목만 재사용한다", async () => {
  let count = 0;
  const { root, dir, read, analyze, save, guide } = await prepare({
    async encode() {
      count++;
      return fake.encode();
    },
  });
  assert.equal(count, 0);
  const result = await analyze();
  assert.equal(count, 6);
  assert.equal(result.stage, "candidate");
  assert.match(read("후보.txt"), /저장 가능 +정보 위계/);
  assert(!existsSync(join(root, "Memory")));
  await assert.rejects(save({ visual: ["emphasis", "emphasis"] }));
  await assert.rejects(save({ visual: ["temperature"] }));
  const saved = await save({ visual: ["emphasis"] });
  checkComparisonPrompt(read, guide);
  assert.equal(saved.stage, "saved");
  assert(!saved.applied);
  assert(!existsSync(join(dir, "DesignSkills")));
  const published = JSON.parse(read("visual.json"));
  assert.deepEqual(
    published.rules.map((r) => r.key),
    ["emphasis"]
  );
  assert.deepEqual(published.metrics, []);
  const journal = new Journal(root);
  assert.equal(journal.read().live[0].value.shelf, null);
  const s = new SignageSession({}, false, undefined, new MemorySession(root, fake));
  await s.invoke("signage_plan_new", { form: request(3) });
  const query = { action: "suggest", kind: "wall", source: "draft", guide };
  await assert.rejects(s.learn({ ...query, guide: "../검토-1234-5678" }));
  await assert.rejects(s.learn({ ...query, kind: "channel" }));
  const compared = await s.learn(query);
  assert.equal(compared.stage, "held");
  assert.match(readFileSync(join(root, compared.folder, "추천.txt"), "utf8"), /비슷함 +정보 위계/);
  appendFileSync(join(dir, "visual.json"), " ");
  await assert.rejects(s.learn(query), /기억/);
  for (const r of [result, saved, compared])
    assert.doesNotMatch(JSON.stringify(r), /연습치과|정보 위계|번호 \d{6}|\.sqlite|검증용|data:image/);
});
test("수정 이력이 없는 첫날에도 고른 기준과 시안을 비교하고 상호만 바꿔 재확인한다", async () => {
  const { root, guide, analyze, save, read } = await prepare();
  await analyze();
  const saved = await save({ keys: ["width", "tone"], visual: ["emphasis"] });
  checkComparisonPrompt(read, guide);
  assert(!JSON.stringify(saved).includes(guide));
  assert.match(saved.message, /마지막 한 줄/);
  const session = new SignageSession({}, false, undefined, new MemorySession(root, fake));
  const query = { action: "suggest", kind: "wall", source: "draft", guide };
  const reports = [];
  for (const [namePercent, expected] of [
    [80, "54.6%    범위 밖"],
    [96, "65.5%    범위 안"],
  ]) {
    await session.invoke("signage_plan_new", { form: { ...request(3), namePercent } });
    const compared = await session.learn(query);
    assert.equal(compared.stage, "held");
    assert.equal(compared.applied, false);
    const file = join(root, compared.folder, "추천.txt");
    const report = readFileSync(file, "utf8");
    assert.match(report, /내 디자인 스킬과 시안 비교/);
    assert.match(report, /변경 제안만 보류/);
    assert(report.includes("상호 너비    기준 65.2% ± 9.5%p    현재 " + expected));
    assert.match(report, /참고할 채택 0건/);
    assert.doesNotMatch(report, /제안번호/);
    reports.push({ file, report });
  }
  assert.notEqual(reports[0].file, reports[1].file);
  assert.equal(readFileSync(reports[0].file, "utf8"), reports[0].report);
  assert.deepEqual(
    new Journal(root).read().live.map(({ value }) => value.type),
    ["guide"]
  );
});
test("수치만 선택해도 기준·현재값을 비교하고 SKILL.md 변조 시 보류", async () => {
  const { root, dir, guide, analyze, save, read } = await prepare();
  await analyze();
  await save({ keys: ["width", "tone"] });
  checkComparisonPrompt(read, guide);
  const data = new Journal(root).read().live[0].value;
  assert.deepEqual(
    data.metrics.map((r) => r.key),
    ["width", "tone"]
  );
  assert.deepEqual(data.rules, []);
  verifyGuide(root, data);
  const s = new SignageSession({}, false, undefined, new MemorySession(root, fake));
  await s.invoke("signage_plan_new", { form: request(0) });
  const report = await s.learn({ action: "suggest", kind: "wall", source: "draft", guide });
  const file = readFileSync(join(root, report.folder, "추천.txt"), "utf8");
  assert.match(file, /상호 너비 +기준 .*현재 .*%/);
  assert.match(file, /배경 밝기 +기준 밝은 배경/);
  assert.doesNotMatch(file, /정보 위계/);
  const folder = join(dir, "DesignSkills");
  appendFileSync(join(folder, readdirSync(folder)[0], "SKILL.md"), " ");
  assert.throws(() => verifyGuide(root, data), /기억/);
});
test("제안에서 계획을 만든 뒤 선택한 시각 규칙이 바뀌어도 Illustrator를 호출하지 않는다", async () => {
  const { root, dir, guide, analyze, save } = await prepare();
  await analyze();
  await save({ visual: ["emphasis"] });
  let calls = 0;
  const s = new SignageSession(
    {
      async perform() {
        calls++;
        return {};
      },
    },
    false,
    undefined,
    new MemorySession(root, fake)
  );
  const pin = (r, file) =>
    Number(/번호 (\d{6})/.exec(readFileSync(join(root, r.folder, file + ".txt"), "utf8"))[1]);
  for (let i = 0; i < 3; i++) {
    for (const value of [100, 90 + i]) await s.invoke("signage_plan_new", { form: request(i, value) });
    const report = await s.learn({
      action: "review",
      source: "draft",
      kind: "wall",
      decision: "accept",
      reason: "balance",
    });
    await s.learn({ action: "remember", code: pin(report, "기록표") });
  }
  await s.invoke("signage_plan_new", { form: request(3) });
  const result = await s.learn({ action: "suggest", source: "draft", kind: "wall", guide });
  const { ticket } = await s.invoke("signage_plan_new", { form: request(3), memoryCode: pin(result, "추천") });
  appendFileSync(join(dir, "visual.json"), " ");
  await assert.rejects(s.invoke("signage_apply", { ticket }), /기억/);
  assert.equal(calls, 0);
});
test("비동기 추론 중 승인 자료가 달라지면 저장번호를 발급하지 않는다", async () => {
  let release, started;
  const gate = new Promise((r) => {
      release = r;
    }),
    seen = new Promise((r) => {
      started = r;
    });
  const { root, dir, folder, s, analyze } = await prepare({
    async encode() {
      started();
      await gate;
      return fake.encode();
    },
  });
  const run = analyze();
  await seen;
  await assert.rejects(s.invoke({ action: "cancel" }), /처리 중/);
  appendFileSync(join(folder, readdirSync(folder)[0]), "changed");
  release();
  await assert.rejects(run, /바뀌었/);
  assert(!existsSync(join(dir, "후보.txt")));
  assert(!existsSync(join(root, "Memory")));
});
