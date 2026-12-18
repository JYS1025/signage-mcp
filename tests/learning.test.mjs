import assert from "node:assert/strict";
import test from "node:test";
import {
  appendFileSync,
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
import { DatabaseSync } from "node:sqlite";
import { scratch } from "../scripts/workspace.mjs";
import { request } from "../scripts/learning-cycle.mjs";
import { MemorySession } from "../dist/src/learning/memory.js";
import { Journal } from "../dist/src/learning/journal.js";
import { recall } from "../dist/src/learning/preferences.js";
import { fitRanker, comparison } from "../dist/src/learning/ranker.js";
import { SignageSession } from "../dist/src/illustrator/session.js";
import { training } from "../dist/src/illustrator/training.js";
import { toolResult } from "../dist/src/illustrator/mcp.js";
import { editProposal, selectionContext } from "../dist/src/learning/revision.js";

const home = scratch("experience-tests");
const temp = () => mkdtempSync(join(home, "case-"));
const fake = {
  async encode() {
    return {
      vector: Array(512).fill(1 / Math.sqrt(512)),
      margins: { emphasis: 0.02, temperature: 0.05, simplicity: 0.02, variety: 0 },
    };
  },
};
const traits = { simplicity: 0, emphasis: 0, temperature: 0, variety: null };
const layout = { source: "draft", kind: "wall" };
const review = { ...layout, action: "review", reason: "balance", decision: "accept" };
const suggest = { ...layout, action: "suggest" };
const pin = (root, r, file) =>
  Number(/번호 (\d{6})/.exec(readFileSync(join(root, r.folder, file + ".txt"), "utf8"))[1]);
const wrong = (n) => (n === 999999 ? n - 1 : n + 1);
const draft = (s, i, p = 100, more = {}) => s.invoke("signage_plan_new", { form: { ...request(i, p), ...more } });
const double = async (s, i = 0) => {
  await draft(s, i);
  return draft(s, i, 91);
};
function setup(root = temp(), host = {}, model = fake) {
  let t = 1000;
  const now = () => t;
  const memory = new MemorySession(root, model, now);
  const s = new SignageSession(host, false, now, memory);
  return { root, s, advance: (n) => (t += n), journal: new Journal(root), memory };
}
const query = {
  source: "draft",
  category: "dental_clinic",
  kind: "wall",
  role: "draft",
  ratio: 4.444,
  length: 6,
  width: 0.68,
  height: 0.5,
  tone: "light",
  name: "서로다른치과",
  current: { namePercent: 100, logoPercent: 100, tracking: 26 },
  traits,
};
function fact(history, i, patch = {}) {
  const { name, current, traits, ...scope } = query;
  return {
    ...scope,
    type: "lesson",
    job: history.identify("모의" + i + "연습치과"),
    prior: traits,
    next: traits,
    decision: "accept",
    reason: "balance",
    assisted: false,
    changes: [{ key: "logoPercent", from: 100, to: 89 + i }],
    ...patch,
  };
}
function seed(journal, n = 3, patch = (i) => ({})) {
  for (let i = 1; i <= n; i++) journal.append(journal.read().head, (h) => fact(h, i, patch(i)));
}
test("기본판과 연습은 학습과 제안번호를 받지 않는다", async () => {
  const basic = new SignageSession({});
  await assert.rejects(basic.learn(review), /연결/);
  await assert.rejects(basic.invoke("signage_plan_new", { form: request(1), memoryCode: 123456 }));
  const { s, root } = setup();
  const sel = await s.invoke("signage_selection", { practice: true });
  const plan = await s.invoke("signage_plan_edit", { selection: sel.selection, edits: [{ key: "A", scale: 90 }] });
  await s.invoke("signage_apply", { ticket: plan.ticket });
  await assert.rejects(s.learn(review), /최근/);
  await assert.rejects(
    s.learn({
      ...review,
      source: "illustrator",
      category: "dental_clinic",
      title: "B",
      role: "logo",
      target: "A",
    }),
    /최근/
  );
  await assert.rejects(s.learn({ ...review, path: "file.png" }));
  assert.deepEqual(readdirSync(root), []);
});
test("같은 의뢰의 실제로 바뀐 두 v002에만 기록표를 만들고 확인 뒤에만 영속화", async () => {
  const { s, root, journal } = setup();
  await draft(s, 0);
  await draft(s, 1, 90);
  await assert.rejects(s.learn(review), /같은 의뢰/);
  await draft(s, 1, 90);
  await assert.rejects(s.learn(review), /같은 의뢰/);
  await draft(s, 1, 90, { phone: "02-0000-0000" });
  await assert.rejects(s.learn(review), /같은 의뢰/);
  await double(s, 2);
  const report = await s.learn(review),
    code = pin(root, report, "기록표");
  assert.equal(journal.read().live.length, 0);
  assert(!existsSync(join(root, "Memory")));
  assert.deepEqual(
    readdirSync(join(root, report.folder)).map((x) => x.normalize()),
    ["기록표.txt"]
  );
  assert(!JSON.stringify(report).includes(String(code)));
  await assert.rejects(s.learn({ action: "remember", code: wrong(code) }), /번호/);
  const completed = await s.learn({ action: "remember", code });
  assert.equal(completed.stage, "remembered");
  await assert.rejects(s.learn({ action: "remember", code }), /최근/);
  const state = new Journal(root).read();
  assert.equal(state.live.length, 1);
  assert.deepEqual(state.live[0].value.changes, [{ key: "logoPercent", from: 100, to: 91 }]);
  const bytes = readFileSync(join(root, "Memory/memory.sqlite"));
  for (const word of ["꿈결", "연습치과", "02-0000", root, ".png", "pixel_values", "image_embeds"])
    assert(!bytes.includes(word));
});
test("유효 시간, 세 차례 번호 오류, 취소와 보고서 변조를 구별하고 저장을 거부", async () => {
  const { s, advance, root, journal } = setup();
  for (const scenario of ["expired", "wrong", "cancel", "changed", "link"]) {
    await double(s);
    const r = await s.learn({ ...review, localPreview: true }),
      code = pin(root, r, "기록표");
    const store = () => s.learn({ action: "remember", code });
    if (scenario === "expired") advance(300001);
    if (scenario === "wrong")
      for (let i = 0; i < 3; i++) await assert.rejects(s.learn({ action: "remember", code: wrong(code) }), /번호/);
    if (scenario === "cancel") await s.invoke("signage_clear", {});
    if (scenario === "changed") appendFileSync(join(root, r.folder, "변경후.png"), "changed");
    if (scenario === "link") linkSync(join(root, r.folder, "기록표.txt"), join(root, "linked.txt"));
    await assert.rejects(store());
    assert.equal(journal.read().live.length, 0);
  }
});
test("중복 의뢰는 한 건으로 교체하고 이력 철회는 과거 판단을 되살리지 않는다", () => {
  const journal = new Journal(temp());
  seed(journal, 3);
  const prior = journal.read();
  assert.deepEqual(recall(prior, query).options[0], [{ key: "logoPercent", from: 100, to: 91 }]);
  journal.append(prior.head, (h) => fact(h, 1, { decision: "reject" }));
  assert.throws(() => journal.append(prior.head, (h) => fact(h, 4)), /기억/);
  const next = journal.read();
  assert.equal(next.live.length, 3);
  assert.equal(next.live[2].value.decision, "reject");
  assert.equal(recall(next, query).options.length, 0);
  journal.append(next.head, () => ({ type: "withdraw", row: 4 }));
  const end = journal.read();
  assert.deepEqual(
    end.live.map((x) => x.row),
    [2, 3]
  );
  assert.equal(end.identify("테 스트!1"), end.identify("테스트1"));
  assert.notEqual(end.identify("테스트1"), new Journal(temp()).read().identify("테스트1"));
});
test("업종과 간판 종류, 조건, 색과 시각 증거, 같은 상호와 반례를 분리", () => {
  const journal = new Journal(temp());
  seed(journal, 3);
  const list = journal.read();
  assert.equal(recall(list, query).support, 3);
  for (const patch of [
    { category: "shop" },
    { role: "phone" },
    { kind: "channel" },
    { tone: "dark" },
    { ratio: 6.5 },
    { width: 0.3 },
    { length: 10 },
    { traits: { ...traits, temperature: 1 } },
    { name: "모의1연습치과" },
    { current: { ...query.current, logoPercent: 80 } },
  ])
    assert.deepEqual(recall(list, { ...query, ...patch }).options, []);
  for (const change of [
    { assisted: true },
    { reason: "brand" },
    { reason: "site" },
    { reason: "customer" },
    { decision: "reject" },
    { changes: [{ key: "logoPercent", from: 100, to: 108 }] },
  ]) {
    const h = {
      ...list,
      live: list.live.map((x, i) => (i !== 1 ? x : { ...x, value: { ...x.value, ...change } })),
    };
    assert.equal(recall(h, query).options.length, 0);
  }
  journal.append(list.head, (h) => fact(h, 5, { decision: "reject", assisted: true }));
  const decision = recall(journal.read(), query);
  assert.equal(decision.vetoes, 1);
  assert.equal(decision.options.length, 0);
});
test("조합을 분해하거나 새 값을 섞지 않고 실제 채택한 설정만 사용", () => {
  const journal = new Journal(temp());
  seed(journal, 3, (i) => ({
    changes: [
      { key: "logoPercent", from: 100, to: 90 + i },
      { key: "tracking", from: 26, to: [41, 35, 38][i - 1] },
    ],
  }));
  const list = journal.read(),
    result = recall(list, query);
  assert.equal(result.options.length, 3);
  for (const x of result.options)
    assert(list.live.some((e) => JSON.stringify(e.value.changes) === JSON.stringify(x)));
  journal.append(list.head, (h) => fact(h, 4, { reason: "customer", decision: "reject" }));
  assert.equal(recall(journal.read(), query).support, 3);
});
test("제안번호를 현재 form과 이력에 묶고 변경 전 입력이나 데이터가 다르면 거부", async () => {
  const { root, journal, s } = setup();
  seed(journal);
  await draft(s, 3);
  const first = await s.learn(suggest);
  assert.equal(first.stage, "suggestion");
  const code = pin(root, first, "추천");
  await assert.rejects(s.invoke("signage_plan_new", { form: request(1), memoryCode: code }), /최근/);
  await assert.rejects(s.invoke("signage_plan_new", { form: request(3), memoryCode: code }), /최근/);
  await draft(s, 3);
  const second = await s.learn(suggest);
  journal.append(journal.read().head, (h) => fact(h, 5, { decision: "reject" }));
  await assert.rejects(
    s.invoke("signage_plan_new", { form: request(3), memoryCode: pin(root, second, "추천") }),
    /기억/
  );
});
test("자동 제안을 다시 채택해도 독립 근거의 수가 늘지 않는다", async () => {
  const { root, journal, s } = setup();
  seed(journal);
  await draft(s, 3);
  const r = await s.learn(suggest);
  const answer = await s.invoke("signage_plan_new", { form: request(3), memoryCode: pin(root, r, "추천") });
  assert(answer.actions.some((x) => x.includes("91%")));
  const report = await s.learn(review);
  await s.learn({ action: "remember", code: pin(root, report, "기록표") });
  const after = journal.read();
  assert(after.live.at(-1).value.assisted);
  assert.equal(recall(after, query).eligible, 3);
});
test("손상된 이벤트나 로컬 링크가 있어도 이력 보호와 비공개 오류 응답 유지", async () => {
  const { root, journal, s } = setup();
  seed(journal, 1);
  const path = join(root, "Memory", "memory.sqlite");
  const db = new DatabaseSync(path);
  db.exec("UPDATE events SET payload='{}'");
  db.close();
  assert.throws(() => journal.read(), /기억/);
  const failed = await toolResult(() => s.learn({ action: "history" }));
  assert(failed.isError);
  assert(!JSON.stringify(failed).includes(root));
  const a = temp(),
    b = temp();
  symlinkSync(b, join(a, "Memory"), "dir");
  assert.throws(() => new Journal(a).read());
  assert.deepEqual(readdirSync(b), []);
  const c = temp();
  mkdirSync(join(c, "Memory"));
  linkSync(path, join(c, "Memory/memory.sqlite"));
  assert.throws(() => new Journal(c).read());
  const d = temp();
  mkdirSync(join(d, "Memory"));
  writeFileSync(join(d, "Memory/memory.sqlite-journal"), "blocked");
  assert.throws(() => new Journal(d).read());
});
const object = {
  source: "illustrator",
  kind: "wall",
  category: "dental_clinic",
  title: "B",
  target: "A",
  role: "logo",
};
const copyReview = { ...object, action: "review", decision: "accept", reason: "hierarchy" };
function copyHost(overrides = {}) {
  const original = training(),
    counter = { saves: 0 };
  const host = {
    async inspect() {
      return { state: original.state, sha256: "a".repeat(64) };
    },
    async perform(work) {
      counter.saves++;
      const next = training(work.edits);
      return {
        folderId: "mock",
        file: "mock.ai",
        before: original.image,
        after: next.image,
        edited: work.edits.map((e) => next.state.selected["ABCD".indexOf(e.key)]),
        ...overrides,
      };
    },
  };
  return { host, counter, original };
}
async function copy(s, edits = [{ key: "A", scale: 90 }]) {
  const { selection } = await s.invoke("signage_selection", { practice: false });
  const plan = await s.invoke("signage_plan_edit", { selection, edits });
  return s.invoke("signage_apply", { ticket: plan.ticket });
}
test("모의 사본은 확인된 상호 역할·단일 대상·전후 그림·검증된 객체를 모두 요구", async () => {
  const { host, original } = copyHost();
  const { s, root, journal } = setup(temp(), host);
  const saved = await copy(s);
  assert(!JSON.stringify(saved).includes("mock.ai"));
  for (const patch of [
    { title: "A" },
    { role: "phone" },
    { role: "name" },
    { target: "C" },
    { localPreview: true },
  ])
    await assert.rejects(s.learn({ ...copyReview, ...patch }));
  const info = await s.learn(copyReview);
  assert.equal(info.stage, "review");
  assert.deepEqual(
    readdirSync(join(root, info.folder)).map((x) => x.normalize()),
    ["기록표.txt"]
  );
  const report = readFileSync(join(root, info.folder, "기록표.txt"), "utf8");
  assert.doesNotMatch(report, /서울바른|02-0000|mock\.ai|practice:logo/);
  assert.match(report, /100% → 90%/);
  await s.learn({ action: "remember", code: pin(root, info, "기록표") });
  const entry = journal.read().live[0].value;
  assert.equal(entry.source, "illustrator");
  assert.equal(entry.role, "logo");
  assert.equal(entry.job, journal.read().identify(original.state.selected[1].text.value));
  for (const override of [
    { edited: [original.state.selected[0]] },
    { after: original.image },
    { before: undefined },
  ]) {
    const test = setup(temp(), copyHost(override).host);
    await copy(test.s);
    await assert.rejects(test.s.learn(copyReview));
    assert(!existsSync(join(test.root, "Memory")));
  }
});
test("실패, 취소, 문자 대체 및 복수 대상은 사본 기억에 포함하지 않는다", async () => {
  const { host } = copyHost();
  for (const perform of [
    async () => null,
    async () => {
      throw Error("모의 취소");
    },
  ]) {
    const { s } = setup(temp(), { ...host, perform });
    await copy(s).catch(() => null);
    await assert.rejects(s.learn(copyReview), /최근/);
  }
  const { s } = setup(temp(), host);
  await copy(s, [{ key: "B", replace: "우리연습치과" }]);
  await assert.rejects(s.learn({ ...copyReview, role: "name", target: "B" }));
  await copy(s, [
    { key: "A", scale: 90 },
    { key: "B", scale: 93 },
  ]);
  await assert.rejects(s.learn(copyReview));
});
test("사본 경험은 사본에서만 제안하고 승인번호로 계획을 만들어도 실행은 별도", async () => {
  const { host, counter, original } = copyHost();
  const { s, root, journal } = setup(temp(), host);
  const { name, ...context } = selectionContext(original.state, object).view;
  seed(journal, 3, (i) => ({ ...context, changes: [{ key: "scale", from: 100, to: 89 + i }] }));
  assert.equal(recall(journal.read(), query).eligible, 0);
  const { selection } = await s.invoke("signage_selection", { practice: false });
  const proposed = await s.learn({ ...object, action: "suggest" });
  assert.equal(proposed.stage, "suggestion");
  const memoryCode = pin(root, proposed, "추천");
  await assert.rejects(
    s.invoke("signage_plan_edit", { selection, memoryCode, edits: [{ key: "A", scale: 113 }] })
  );
  const plan = await s.invoke("signage_plan_edit", { selection, memoryCode });
  assert.match(plan.actions[0], /91%/);
  assert.equal(counter.saves, 0);
  await s.invoke("signage_apply", { ticket: plan.ticket });
  assert.equal(counter.saves, 1);
  const info = await s.learn(copyReview);
  await s.learn({ action: "remember", code: pin(root, info, "기록표") });
  assert(journal.read().live.at(-1).value.assisted);
  await assert.rejects(s.invoke("signage_apply", { ticket: plan.ticket }));
  assert.equal(counter.saves, 1);
});
test("사본 이동량은 간판 폭·높이 기준으로 환산하고 범위 이탈은 거부", () => {
  const { original } = copyHost();
  const relative = editProposal(original.state, object, [{ key: "dx", from: 0, to: 100 }]);
  assert.equal(relative.dxMm, 4);
  assert.throws(() => editProposal(original.state, object, [{ key: "dy", from: 0, to: -9000 }]));
  assert.throws(() => editProposal(original.state, object, [{ key: "letterGap", from: 0, to: 5 }]));
});
test("전후 분석 중 다른 요청이 접근하거나 로컬 분석에 실패하면 승인 대기 상태를 남기지 않는다", async () => {
  let release, began;
  const entered = new Promise((resolve) => {
    began = resolve;
  });
  const barrier = new Promise((resolve) => {
    release = resolve;
  });
  const { s, root } = setup(
    temp(),
    {},
    {
      async encode() {
        began();
        await barrier;
        throw Error("모의 모델 실패");
      },
    }
  );
  await double(s);
  const pending = s.learn(review);
  await entered;
  await assert.rejects(s.invoke("signage_clear", {}), /진행/);
  await assert.rejects(s.learn({ action: "history" }), /진행/);
  release();
  await assert.rejects(pending, /학습을 마치지/);
  assert.deepEqual(readdirSync(root), []);
});
test("명시적 비교만 순위 학습에 쓰고 상충하는 선호와 비교 대상 부족은 보류", () => {
  const cases = Array.from({ length: 8 }, (_, i) =>
    comparison.parse({
      preferred: i % 2 === 0 ? "before" : "after",
      version: 1,
      delta: [i % 2 === 0 ? -0.5 : 0.5, ...Array(10).fill(0)],
    })
  );
  const learned = fitRanker(cases);
  assert.equal(learned.hits, 8);
  assert(learned.score(cases[1].delta) > 0 && learned.score(cases[0].delta) < 0);
  const reverse = fitRanker(cases.map((p) => ({ ...p, preferred: p.preferred === "after" ? "before" : "after" })));
  assert(reverse.score(cases[1].delta) < 0);
  assert.equal(fitRanker(cases.slice(0, 5)), undefined);
  assert.equal(fitRanker(cases.map((p) => ({ ...p, preferred: "after" }))), undefined);
  assert.equal(fitRanker(cases.map((p) => ({ ...p, delta: cases[0].delta }))), undefined);
  assert.equal(fitRanker(cases.map((p) => ({ ...p, delta: Array(11).fill(0) }))), undefined);
  assert.throws(() => comparison.parse({ ...cases[0], delta: [2] }));
  assert.throws(() => comparison.parse({ ...cases[0], name: "test" }));
  assert.equal(fitRanker(Array(5).fill(cases).flat()).count, 24);
});
test("채택만 해서는 비교 선호를 추론하지 않으며 개인 조건과 추천 재채택은 순위 학습에서 제외", async () => {
  const { s, root, journal } = setup();
  await double(s);
  await assert.rejects(s.learn({ ...review, preferred: "before" }), /일치/);
  for (const [i, item] of [
    review,
    { ...review, preferred: "after" },
    { ...review, reason: "customer", preferred: "after" },
    { ...review, decision: "reject", preferred: "before" },
  ].entries()) {
    await double(s, i);
    const result = await s.learn(item);
    await s.learn({ action: "remember", code: pin(root, result, "기록표") });
    const latest = journal.read().live.at(-1).value;
    if (i === 0 || i === 2) assert.equal(latest.pair, undefined);
    else {
      assert.equal(latest.pair.preferred, item.preferred);
      assert(latest.pair.delta.some((x) => x !== 0));
    }
  }
});
test("반려한 안과 새 추천 전의 ticket은 실행할 수 없다", async () => {
  const { s, journal, root } = setup();
  const before = await double(s);
  const r = await s.learn({ ...review, decision: "reject" });
  await assert.rejects(s.invoke("signage_apply", { ticket: before.ticket }), /선택|만료|다시|시간|확인|바뀌/);
  await assert.rejects(s.learn({ action: "remember", code: pin(root, r, "기록표") }));
  seed(journal);
  const plan = await draft(s, 3);
  assert.equal((await s.learn(suggest)).stage, "suggestion");
  await assert.rejects(s.invoke("signage_apply", { ticket: plan.ticket }), /선택|만료|다시|시간|확인|바뀌/);
});

test("변경안을 승인하기 전 다른 대화의 근거 철회나 새 반례가 있으면 실행을 멈춘다", async () => {
  for (const change of ["withdraw", "veto", "unrelated", "accept"]) {
    const { host, counter } = copyHost();
    const { s, root, journal } = setup(temp(), {
      ...host,
      async perform() {
        counter.saves++;
        return {};
      },
    });
    seed(journal);
    await draft(s, 3);
    const r = await s.learn(suggest);
    const plan = await s.invoke("signage_plan_new", { form: request(3), memoryCode: pin(root, r, "추천") });
    if (change === "withdraw") {
      const second = setup(root).s;
      const list = await second.learn({ action: "history" });
      await second.learn({ action: "withdraw", row: 2, code: pin(root, list, "이력") });
    } else if (change === "accept") {
      const table = await s.learn(review);
      await s.learn({ action: "remember", code: pin(root, table, "기록표") });
    } else {
      journal.append(journal.read().head, (h) =>
        fact(h, 4, { decision: "reject", kind: change === "veto" ? "wall" : "channel" })
      );
    }
    const apply = () => s.invoke("signage_apply", { ticket: plan.ticket });
    if (change === "withdraw" || change === "veto") {
      await assert.rejects(apply(), /기억/);
      await assert.rejects(apply());
      assert.equal(counter.saves, 0);
    } else {
      await apply();
      assert.equal(counter.saves, 1);
    }
  }
});

test("직접 다른 사본 변경안을 만든 뒤 예전 제안번호를 다시 쓰지 못한다", async () => {
  const { host, counter, original } = copyHost();
  const { s, root, journal } = setup(temp(), host);
  const { name, ...context } = selectionContext(original.state, object).view;
  seed(journal, 3, (i) => ({ ...context, changes: [{ key: "scale", from: 100, to: 89 + i }] }));
  const { selection } = await s.invoke("signage_selection", { practice: false });
  const proposed = await s.learn({ ...object, action: "suggest" });
  const memoryCode = pin(root, proposed, "추천");
  await s.invoke("signage_plan_edit", { selection, edits: [{ key: "A", scale: 97 }] });
  await assert.rejects(s.invoke("signage_plan_edit", { selection, memoryCode }));
  assert.equal(counter.saves, 0);
});

test("반려 기록표 작성 중 분석이 실패해도 반려한 시안의 실행 권한은 사라진다", async () => {
  let applied = 0;
  const { s } = setup(
    temp(),
    {
      async perform() {
        applied++;
        return {};
      },
    },
    {
      async encode() {
        throw Error("모의 추론 중단");
      },
    }
  );
  const plan = await double(s);
  await assert.rejects(s.learn({ ...review, decision: "reject" }));
  await assert.rejects(s.invoke("signage_apply", { ticket: plan.ticket }));
  assert.equal(applied, 0);
});
