import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, readdirSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { z } from "zod";
import { SignageSession, serverId, names } from "../src/illustrator/session.js";
import { IllustratorHost, type Host, type Work, verifyEdit, readImage } from "../src/illustrator/adapter.js";
import { training } from "../src/illustrator/training.js";
import { compose } from "../src/illustrator/script.js";
import { describe, localEdits, checkEdits, type Edit } from "../src/illustrator/selection.js";
import { Catalog } from "../src/catalog/catalog.js";
import { SkillShelf } from "../src/catalog/lab.js";
import { seedDemo } from "../src/catalog/import.js";
import { decode } from "../src/catalog/decode.js";
import {
  archivePreview,
  recommendation,
  recommendations,
  suggestCategory,
} from "../src/illustrator/references.js";
import { hash } from "../src/checkpoint.js";
import { initialPlan, reviseName } from "../src/design.js";
import { renderLocal } from "../src/render.js";
import { parseKorean, example } from "../src/brief.js";

const draft = {
  category: "dental_clinic",
  businessName: "서울바른치과",
  productionWidthMm: 4000,
  productionHeightMm: 900,
};
const request = "상호명을 조금 더 크게 하고 왼쪽 로고는 줄여줘. 전화번호는 오른쪽으로 옮겨줘.";
const privateInfo =
  /서울바른치과|02-0000-0000|연습용 치과|practice:|Pretendard|심볼|\/proof\/|base64|시크릿|\.ai\b|\.png\b|uuid/i;
const noDetails = (value: unknown) => assert.doesNotMatch(JSON.stringify(value), privateInfo);
function scratch(t: TestContext) {
  const path = mkdtempSync(join(tmpdir(), "studio-mcp-"));
  t.after(() => rmSync(path, { recursive: true, force: true }));
  return path;
}
function setup(panel = false, extra: Partial<Host> = {}) {
  const state = training().state;
  let now = 1000;
  const calls: Work[] = [];
  const host: Host = {
    status: async () => ({ available: false, running: false, connection: "none" }),
    inspect: async (p) => {
      assert.equal(p, panel);
      return { state, sha256: hash("fixture") };
    },
    perform: async (work) => {
      calls.push(work);
      return null;
    },
    ...extra,
  };
  const session = new SignageSession(host, panel, () => now);
  const select = async () => (await session.invoke("signage_selection", {})).selection;
  const plan = async (selection: unknown) => session.invoke("signage_plan_edit", { selection, prompt: request });
  const apply = async (ticket: unknown) => session.invoke("signage_apply", { ticket });
  return {
    session,
    select,
    plan,
    apply,
    calls,
    advance: () => {
      now += 300001;
    },
  };
}

test("실제 stdio MCP는 6개 도구만 노출하며 다른 작업 폴더에서도 연습하고 원격 응답에서 고객 정보를 뺀다", async (t) => {
  const cwd = scratch(t);
  const client = new Client({ name: "studio-test", version: "1.0" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [resolve("dist/src/illustrator/server.js")],
    cwd,
    stderr: "ignore",
    env: { HOME: cwd, USERPROFILE: cwd },
  });
  t.after(async () => {
    await client.close();
  });
  await client.connect(transport);
  assert.deepEqual(client.getServerVersion(), serverId);
  const tools = (await client.listTools()).tools;
  assert.deepEqual(tools.map((t) => t.name).sort(), [...names].sort());
  assert.equal(tools.length, 6);
  for (const tool of tools) assert.equal(tool.annotations?.readOnlyHint, tool.name !== "signage_apply");
  const call = async (name: string, args: Record<string, unknown> = {}, failed = false) => {
    const result = await client.callTool({ name, arguments: args });
    const raw = z
      .array(z.object({ type: z.literal("text"), text: z.string() }))
      .length(1)
      .parse(result.content)[0]!.text;
    assert.equal(!!result.isError, failed, raw.slice(0, 230));
    if (failed) return {};
    const obj = JSON.parse(raw) as Record<string, unknown>;
    noDetails(obj);
    return obj;
  };
  const info = await call("signage_status");
  assert.equal(info.autoLaunch, false);
  assert.equal(info.privatePanel, false);
  await call("signage_selection", { practice: true, jsx: "return 2" }, true);
  await call("execute_jsx", { code: "return 1" }, true);
  const { selection, details } = await call("signage_selection", { practice: true });
  const items = z.object({ items: z.array(z.object({ key: z.string(), role: z.string() })) }).parse(details).items;
  assert.deepEqual(
    items.map((i) => i.key + ":" + i.role),
    ["A:vector", "B:text", "C:phone"]
  );
  await call("signage_plan_edit", { selection, edits: [{ key: "B", script: "x" }] }, true);
  await call("signage_plan_edit", { selection, prompt: "로고만 삭제" }, true);
  const edit = await call("signage_plan_edit", { selection, prompt: request });
  assert.match(JSON.stringify(edit.actions), /105%/);
  assert.match(JSON.stringify(edit.actions), /오른쪽 1 mm/);
  assert.equal(edit.needsIllustrator, false);
  assert.deepEqual(await call("signage_apply", { ticket: edit.ticket }), {
    operation: "practice",
    practice: true,
    illustrator: false,
    filesCreated: 0,
  });
  await call("signage_apply", { ticket: edit.ticket }, true);
  const plan = await call("signage_plan_new", { form: draft });
  assert.equal(plan.needsIllustrator, true);
  assert.match(JSON.stringify(plan.actions), /4000 × 900 mm/);
  assert.deepEqual(await call("signage_clear"), { cleared: true });
  await call("signage_apply", { ticket: plan.ticket }, true);
  assert.deepEqual(readdirSync(cwd), []);
});

test("외부 MCP와 개인용 도우미가 사용할 수 있는 데이터가 다르고, 제출한 변경만 확인을 요청한다", async () => {
  for (const panel of [false, true]) {
    const h = setup(panel);
    const res = await h.session.invoke("signage_selection", {});
    if (panel) assert.match(JSON.stringify(res), /서울바른치과/);
    else noDetails(res);
    const { ticket, actions } = await h.session.invoke("signage_plan_edit", {
      selection: res.selection,
      edits: [{ key: "B", replace: "시크릿치과" }],
    });
    if (panel) assert.match(JSON.stringify(actions), /시크릿치과/);
    else noDetails(actions);
    assert.equal(h.calls.length, 0);
    assert.deepEqual(await h.apply(ticket), { cancelled: true });
    assert.equal(h.calls.length, 1);
    const w = h.calls[0]!;
    assert(w.operation === "copy" && w.edits[0]?.replace === "시크릿치과" && w.sha256 === hash("fixture"));
    await assert.rejects(h.apply(ticket));
    assert.equal(h.calls.length, 1);
  }
});

test("재선택, 재계획, 입력 혼용, 5분 만료, 승인 취소, 연결 오류 뒤 이전 요청을 실행하지 않는다", async () => {
  const h = setup();
  const first = await h.select(),
    second = await h.select();
  await assert.rejects(h.plan(first));
  const a = await h.plan(second);
  await assert.rejects(
    h.session.invoke("signage_plan_edit", { selection: second, prompt: request, edits: [{ key: "A", scale: 90 }] })
  );
  await assert.rejects(h.apply(a.ticket));
  const b = await h.select(),
    p = await h.plan(b);
  await h.plan(b);
  await assert.rejects(h.apply(p.ticket));
  const old = await h.plan(await h.select());
  h.advance();
  await assert.rejects(h.apply(old.ticket));
  const stale = await h.select();
  h.advance();
  await assert.rejects(h.plan(stale));
  assert.deepEqual(h.calls, []);
  const refused = setup(false, { inspect: async () => null });
  assert.deepEqual(await refused.session.invoke("signage_selection", {}), { cancelled: true });
  let count = 0;
  const lost = setup(false, {
    perform: async () => {
      count++;
      throw Error("test loss");
    },
  });
  const ticket = (await lost.plan(await lost.select())).ticket;
  await assert.rejects(lost.apply(ticket), /test loss/);
  await assert.rejects(lost.apply(ticket));
  assert.equal(count, 1);
});

test("원본 읽기가 끝나기 전에는 두 번째 도구 요청을 차단하고 큐를 복구한다", async () => {
  let resume!: () => void;
  const gate = new Promise<void>((done) => {
    resume = done;
  });
  const h = setup(false, {
    inspect: async () => {
      await gate;
      return null;
    },
  });
  const first = h.select();
  await assert.rejects(h.select(), /진행 중/);
  await assert.rejects(h.session.invoke("signage_clear", {}), /진행 중/);
  resume();
  assert.equal(await first, undefined);
  assert.deepEqual(await h.session.invoke("signage_clear", {}), { cleared: true });
});

test("간판 생성은 색과 치수를 검증하고 새 문서 계획에만 연결한다", async () => {
  const h = setup(true);
  for (const f of [
    { ...draft, background: "#112F54" },
    { ...draft, businessName: "" },
    { ...draft, productionWidthMm: 10 },
    { ...draft, folder: "/test" },
  ])
    await assert.rejects(h.session.invoke("signage_plan_new", { form: f }));
  const plan = await h.session.invoke("signage_plan_new", { form: draft });
  assert.match(String(plan.image), /^data:image\/png/);
  assert.equal(h.calls.length, 0);
  assert.deepEqual(await h.apply(plan.ticket), { cancelled: true });
  const w = h.calls[0]!;
  assert(w.operation === "create");
  assert.equal(w.version, "v002");
  assert.equal(w.brief.productionWidthMm, 4000);
  assert.equal(w.brief.primary, "#112F54");
});

test("두 PNG의 실측과 자간·문구·중심·UUID를 대조하고 변경과 겹침 오류를 구분한다", (t) => {
  const dir = scratch(t);
  const before = training();
  const described = describe(before.state, true);
  const edits = localEdits(described, request);
  const after = training(edits);
  const objects = edits.map((e) => after.state.selected["ABCD".indexOf(e.key)]!);
  verifyEdit(before.state, edits, objects);
  const first = objects[0]!;
  for (const bad of [
    { ...first, uuid: "malformed" },
    { ...first, bounds: { ...first.bounds, x: first.bounds.x + 1 } },
    { ...first, text: { ...first.text, value: "누락" } },
  ])
    assert.throws(() => verifyEdit(before.state, edits, [bad, ...objects.slice(1)]));
  assert.throws(() => verifyEdit(before.state, edits, objects.slice(1)));
  assert.throws(() => training([{ key: "B", dxMm: 500 }]), /아트보드/);
  assert.throws(() => training([{ key: "A", dxMm: 90 }]), /겹침/);
  assert.throws(() => checkEdits(described, [{ key: "C", replace: "입력 오류" }]));
  const file = join(dir, "after.png");
  writeFileSync(file, after.image, { flag: "wx" });
  const dimensions = { width: 1200, bytes: after.image.length };
  assert.deepEqual(readImage(file, dimensions, 4000 / 900), after.image);
  assert.throws(() => readImage(file, { ...dimensions, width: 600 }, 4000 / 900));
  assert.throws(() => readImage(file, dimensions, 2));
  assert.throws(() => readImage(file, { ...dimensions, bytes: 7 }, 4000 / 900));
});

test("문서나 레이어 이름은 데이터로만 처리하고 저장 스크립트에 임의의 헬퍼를 넣을 수 없다", () => {
  const state = training().state;
  const edits: Edit[] = [{ key: "B", scale: 105 }];
  const base = { op: "copy" as const, edits, folder: "/proof", stamp: "test-stamp" };
  const a = compose({ ...base, state }, "/proof/report.json", 123);
  state.name = "MCP.main MCP.pinDocument ' 한글.ai";
  state.selected[0]!.layer = "MCP.find";
  const b = compose({ ...base, state }, "/proof/report.json", 123);
  assert.equal(a.slice(0, a.indexOf("var args={")), b.slice(0, b.indexOf("var args={")));
  assert.doesNotMatch(b, /MCP\.main = function|MCP\.pinDocument = function/);
});

test("선택 문자에는 자료 출처와 업종이 맞는 검토 자료만 제안하고 근거가 빠진 스킬을 거부한다", async (t) => {
  const dir = scratch(t),
    c = new Catalog(join(dir, "catalog")),
    shelf = new SkillShelf(c);
  t.after(() => c.close());
  const f = { key: "B" as const, category: "dental_clinic" as const },
    s = describe(training().state, true);
  assert.equal(suggestCategory(s), "dental_clinic");
  await seedDemo(c);
  const get = (practice = false) => recommendations(c, shelf, s, f, practice);
  assert.equal(get().refs.length, 0);
  assert.equal(get(true).refs.length, 4);
  const ref = get(true).refs.find((i) => i.scale !== 100)!;
  assert(ref && ref.scale >= 75 && ref.scale <= 125 && ref.image.startsWith("data:image/"));
  const choice = { ...f, id: ref.id };
  const r = recommendation(c, shelf, s, choice, true);
  assert.deepEqual(r.edits, [{ key: "B", scale: ref.scale }]);
  assert.throws(() => recommendation(c, shelf, s, choice, false));
  assert.throws(() => recommendations(c, shelf, s, { ...f, key: "C" }, true));
  assert.throws(() => recommendations(c, shelf, s, { ...f, key: "A" }, false));
  const b = parseKorean(example);
  for (const [n, name] of [
    "한가람",
    "푸른솔",
    "작은숲",
    "소나무",
    "우리들",
    "한마음",
    "아침빛",
    "파란별",
  ].entries()) {
    const job = { ...b, businessName: name + "미소치과", productionWidthMm: 3900 + n * 25 };
    const png = renderLocal(reviseName(initialPlan(job), job, 0.93, 19 + n).plan, [1200]).images.get(1200)!;
    const file = "합성-" + job.businessName + ".png";
    const sheets = await decode(png, "png", file);
    c.transaction(() => c.add("local", file, "png", hash(png), sheets));
  }
  assert.equal(get().refs.length, 0);
  for (const entry of c.entries().filter((i) => i.source === "local")) {
    c.revise(entry.id, {
      ...entry.estimated,
      kind: "wall",
      logo: "left",
      mood: "clean",
      verified: true,
      allowLearning: true,
    });
  }
  assert.equal(get().refs.length, 4);
  const scope = { source: "local" as const, category: draft.category as "dental_clinic" };
  const st = shelf.study(scope);
  const saved = shelf.publish({ scope, study: st.id, keys: ["width", "height"] });
  assert.equal(get().skills.length, 1);
  assert.equal(get(true).skills.length, 0);
  assert.equal(recommendations(c, shelf, s, { ...f, category: "academy" }, false).skills.length, 0);
  const pick = { ...f, id: saved.id };
  assert(recommendation(c, shelf, s, pick, false).digest);
  const item = c.entries().find((v) => v.source === "local")!;
  c.forgetFile(item.id);
  assert.equal(get().skills.length, 0);
  assert.throws(() => recommendation(c, shelf, s, pick, false));
});

test("결과 보관은 승인 전 PNG의 해시와 세션 경로를 검사하고 같은 파일은 한 번만 등록한다", async (t) => {
  const dir = scratch(t),
    c = new Catalog(join(dir, "catalog"));
  t.after(() => c.close());
  const id = "session-20261215000000-Ab4CD7",
    p = join(dir, id);
  mkdirSync(p);
  const png = readFileSync("examples/dental/v002/preview-1200.png");
  writeFileSync(join(p, "after.png"), png, { flag: "wx" });
  writeFileSync(
    join(p, "receipt.json"),
    JSON.stringify({ file: "metadata-only", after: hash(png), approvedForProduction: false }),
    { flag: "wx" }
  );
  await assert.rejects(archivePreview(c, dir, "../" + id));
  assert.deepEqual(await archivePreview(c, dir, id), { added: true });
  assert.deepEqual(await archivePreview(c, dir, id), { added: false });
  assert.equal(c.entries()[0]!.source, "local");
  assert(!c.entries()[0]!.review);
  writeFileSync(join(p, "after.png"), Buffer.from("changed"));
  await assert.rejects(archivePreview(c, dir, id), /바뀌어/);
});

test("승인 취소는 방금 만든 빈 폴더만 지운다. 일부 결과나 연결 오류는 그대로 둔다", async (t) => {
  const dir = scratch(t),
    host = new IllustratorHost(dir);
  const brief = parseKorean(example);
  const work: Work = { operation: "create", brief, plan: initialPlan(brief), version: "v001" };
  const prior = join(dir, "previous");
  mkdirSync(prior);
  host.status = async () => ({ available: true, running: true, connection: "applescript" });
  let mode = "cancel";
  Object.defineProperty(host, "run", {
    value: async ({ folder }: { folder: string }) => {
      if (mode === "unknown") throw Error("unknown");
      if (mode === "partial") writeFileSync(join(folder, "proof.txt"), "보존");
      return null;
    },
  });
  assert.equal(await host.perform(work), null);
  assert.deepEqual(readdirSync(dir), ["previous"]);
  mode = "partial";
  await assert.rejects(host.perform(work));
  const keep = readdirSync(dir).find((f) => f.startsWith("session-"))!;
  assert.equal(readFileSync(join(dir, keep, "proof.txt"), "utf8"), "보존");
  mode = "unknown";
  await assert.rejects(host.perform(work), /unknown/);
  assert.equal(readdirSync(dir).length, 3);
});

test("실제 문서 선택은 그림 요청을 거부하고 앞서 만든 적용 권한도 폐기한다", async () => {
  const h = setup();
  const selection = await h.select();
  const plan = await h.plan(selection);
  await assert.rejects(
    h.session.invoke("signage_plan_edit", { selection, prompt: request, includePreview: true }),
    /채팅에 보내지/
  );
  await assert.rejects(h.apply(plan.ticket));
  assert.deepEqual(h.calls, []);
});

test("서로 다른 채팅과 패널은 Illustrator 승인 창을 겹쳐 띄우지 않고 대기 요청도 재실행하지 않는다", async (t) => {
  const root = scratch(t);
  const a = new IllustratorHost(join(root, "first"), root);
  const b = new IllustratorHost(join(root, "second"), root);
  a.status = b.status = async () => ({ running: true, available: true, connection: "applescript" });
  let finish!: () => void, entered!: () => void;
  const ready = new Promise<void>((r) => (entered = r));
  const hold = new Promise<void>((r) => (finish = r));
  Object.defineProperty(a, "run", {
    value: async () => {
      entered();
      await hold;
      return null;
    },
  });
  let calls = 0;
  Object.defineProperty(b, "run", {
    value: async () => {
      calls++;
      return null;
    },
  });
  const start = a.inspect(false);
  await ready;
  try {
    await assert.rejects(b.inspect(true), /다른 대화/);
    const brief = parseKorean(example);
    await assert.rejects(
      b.perform({ operation: "create", brief, plan: initialPlan(brief), version: "v001" }),
      /다른 대화/
    );
    assert.equal(calls, 0);
  } finally {
    finish();
  }
  assert.equal(await start, null);
  assert.equal(calls, 0);
  assert.equal(await b.inspect(true), null);
  assert.equal(calls, 1);
  assert.deepEqual(readdirSync(root), []);
});

test("Illustrator가 없으면 결과 폴더를 예약하지 않고 기존 잠금과 사용자 파일은 보존한다", async (t) => {
  const root = scratch(t),
    host = new IllustratorHost(join(root, "output"), root);
  const brief = parseKorean(example);
  host.status = async () => ({ available: false, running: false, connection: "none" });
  await assert.rejects(
    host.perform({ operation: "create", brief, plan: initialPlan(brief), version: "v001" }),
    /Illustrator/
  );
  assert.deepEqual(readdirSync(root), []);
  const existing = join(root, ".illustrator-busy");
  mkdirSync(existing);
  writeFileSync(join(existing, "keep"), "확인 중");
  host.status = async () => ({ available: true, running: true, connection: "com" });
  await assert.rejects(host.inspect(false), /다른 대화/);
  assert.equal(readFileSync(join(existing, "keep"), "utf8"), "확인 중");
});
