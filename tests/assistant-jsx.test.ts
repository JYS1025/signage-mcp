import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { selectionTool } from "../src/desktop/selection-tool.js";
import { compose, type Command } from "../src/illustrator/script.js";
import { localEdits, snapshot, describe, checkEdits, type Edit } from "../src/illustrator/selection.js";
import { lesson, selectionMenu } from "../src/illustrator/portable.js";
import { nativeJob } from "../src/native.js";
import { initialPlan } from "../src/design.js";
import { parseKorean, example } from "../src/brief.js";
import { shape } from "../src/font.js";
import { pathBox } from "../src/render.js";

const env = ["illustrator-dom", "assistant-dom"].map((k) => readFileSync("tests/" + k + ".js", "utf8")).join("\n");
const menu = compose({ op: "menu" });
const inspect = compose({ op: "inspect", privatePanel: true }, "/proof/scan.json");
const external = compose({ op: "inspect", privatePanel: false }, "/proof/outer.json");
function harness(flags: Record<string, unknown> = {}, prep = "") {
  const c = createContext({ flags, measure: shape, curveBox: pathBox });
  const run = (s: string) => runInContext(s, c, { timeout: 4000 });
  run(env + "\n" + prep);
  const call = (s: string) => JSON.parse(run(s));
  const state = () => snapshot.parse(call(inspect).data);
  const apply = (edits: Edit[], prior = state(), expires?: number) => {
    const command: Command = { op: "copy", folder: "/proof", stamp: "test-0001", state: prior, edits };
    return call(compose(command, "/proof/out.json", expires));
  };
  const proof = () =>
    call(`JSON.stringify({saves,closed,exportsLog,alerts,questions,coords:app.coordinateSystem,level:app.userInteractionLevel,
    documents:app.documents.length,orig:files.get(file.fsName)===untouched,kept:app.documents.includes(work)&&app.documents.includes(preexisting),
    data:[business.contents,business.x,business.y,business.characters[0].characterAttributes.size],dialogs:dialogCount})`);
  const protectedOriginal = () => {
    const status = proof();
    assert(status.orig && status.kept);
    assert.deepEqual(status.closed, []);
    assert.deepEqual(status.data, ["서울바른치과", 200, 80, 112]);
    assert.equal(status.coords, "original");
    assert.equal(status.level, "normal");
    return status;
  };
  return { call, apply, state, run, proof, protectedOriginal };
}
test("읽기 전용 JSX는 현재 선택에만 접근하며 수정 코드, 디스패처, 저장과 닫기를 포함하지 않는다", () => {
  assert(
    !/MCP\.ops\.\w+ = function|MCP\.main|\.saveAs\(|\.exportFile\(|app\.open\(|\.selection\s*=|\.createOutline\(|\.activate\(|\.copy\(/.test(
      inspect
    )
  );
  assert(
    !/\.close\(SaveOptions|eval\(|executeMenuCommand|\.execute\(|\.remove\(|MCP\.pinDocument|\.selection\s*=/.test(
      menu.replace(/^\s*(?:a|list)\.selection = 0;/gm, "")
    )
  );
  const h = harness();
  const s = h.state();
  assert.equal(s.selected[0]!.text?.value, "서울바른치과");
  assert.equal(s.count, 2);
  assert.equal(h.proof().dialogs, 0);
  assert.equal(h.call(external).data.path, "/source/원본.ai");
  assert.equal(h.proof().dialogs, 1);
  const clean = JSON.stringify(describe(s, false));
  for (const x of ["원본", "같은 이름", "서울바른치과", "sim-", "Pretendard", "레이어", "/source"])
    assert(!clean.includes(x));
  assert.deepEqual(h.protectedOriginal().saves, []);
});
test("채팅 경로는 자체 창을 띄우지 않고 Illustrator 기본 확인에서 거부를 기본값으로 둔다", () => {
  const h = harness({ cancel: 1 });
  const state = h.state();
  const b = parseKorean(example);
  const create = compose(
    { op: "create", folder: "/proof", stamp: "new-1", job: nativeJob(b, initialPlan(b), "v001") },
    "/proof/new.json"
  );
  const copy = compose(
    { op: "copy", state, folder: "/proof", stamp: "test-0001", edits: [{ key: "A", scale: 105 }] },
    "/proof/out.json"
  );
  for (const code of [external, create, copy]) {
    assert.doesNotMatch(code, /new Window|ScriptUI|showModalDialog/);
    assert.match(code, /confirm\([\s\S]*?, true\) === true/);
  }
  assert(h.call(copy).data.cancelled);
  assert.equal(h.proof().documents, 2);
  assert.equal(h.proof().questions[0].join(" ").includes("105%"), true);
  assert.deepEqual(h.protectedOriginal().saves, []);
  const bad = harness({}, "confirm=function(){return 'yes'};");
  assert(bad.call(external).data.cancelled);
  assert(bad.call(create).data.cancelled);
  assert(bad.call(copy).data.cancelled);
  assert.deepEqual(bad.protectedOriginal().saves, []);
});
test("변경되지 않은 원본, 새 복사본, UUID 단일 대상 수정과 두 PNG 내보내기를 모의 검증한다", () => {
  const h = harness();
  const s = h.state();
  const result = h.apply([{ key: "A", scale: 105, tracking: 8, dxMm: 2, dyMm: -1 }], s);
  assert(result.ok, JSON.stringify(result));
  const i = result.data.edited[0];
  assert.equal(i.text.size, 117.6);
  assert.equal(i.text.tracking, 8);
  assert.equal(i.uuid, s.selected[0]?.uuid);
  const base = s.selected[0]!.bounds;
  assert(Math.abs(i.bounds.x + i.bounds.width / 2 - (base.x + base.width / 2 + (2 * 72) / 25.4)) < 0.01);
  assert(Math.abs(i.bounds.y + i.bounds.height / 2 - (base.y + base.height / 2 - 72 / 25.4)) < 0.01);
  const summary = h.protectedOriginal();
  assert.equal(summary.documents, 3);
  assert.deepEqual(summary.saves, ["/proof/edit-test-0001.ai"]);
  assert.deepEqual(summary.exportsLog, ["/proof/before.png", "/proof/after.png"]);
  assert.equal(h.run("work.selection[0]===business"), true);
  assert.equal(h.run("app.activeDocument.textFrames.find(t=>t.uuid===phone.uuid).contents"), "02-0000-0000");
});
test("한국어 지시로 선택 항목 세 개를 구분하고 사용자 문구, 기준 축과 방향을 보존한다", () => {
  const h = harness({}, "work.selection=[phone,business,logo]");
  const s = h.state(),
    model = describe(s, true);
  const edits = localEdits(model, "상호명을 조금 더 크게 하고 왼쪽 로고는 줄여줘. 전화번호는 오른쪽으로 옮겨줘.");
  assert.deepEqual(edits, [
    { key: "B", scale: 105 },
    { key: "A", scale: 95 },
    { key: "C", dxMm: 1 },
  ]);
  const out = h.apply(edits, s);
  assert(out.ok, JSON.stringify(out));
  assert.equal(out.data.edited.length, 3);
  assert.equal(out.data.edited[1].bounds.width, 81.7);
  h.protectedOriginal();
  const t = harness();
  const change = localEdits(describe(t.state(), true), '상호명을 "연두빛치과"로 바꿔 줘');
  assert.equal(t.apply(change).data.edited[0].text.value, "연두빛치과");
  t.protectedOriginal();
});
test("선택 변경, 원본 수정, 중복·분실 UUID, 잘못 열린 문서와 겹침을 저장 전에 거부한다", () => {
  const cases: [Record<string, unknown>, string, string][] = [
    [{}, "work.selection=[phone]", "stale"],
    [{}, "work.name='변경.ai'", "stale"],
    [{}, "work.saved=false", "saved"],
    [{}, "business.x+=0.5", "stale"],
    [{ switchOnConfirm: true }, "", "saved"],
    [{ dirtyOnConfirm: true }, "", "saved"],
    [{ lostId: true }, "", "identity"],
    [{ duplicate: true }, "", "mismatch"],
    [{ wrongSource: true }, "", "ownership"],
    [{ samePath: true }, "", "ownership"],
    [{ wrongScale: true }, "", "mismatch"],
    [{ shiftSibling: true }, "", "others"],
    [{}, "files.set('/proof/base-test-0001.ai','other')", "destination"],
  ];
  for (const [flags, prep, reason] of cases) {
    const h = harness(flags);
    const s = h.state();
    h.run(prep);
    const v = h.apply([{ key: "A", scale: 105 }], s);
    assert.equal(v.error?.code, reason, JSON.stringify({ flags, prep, v }));
    assert.deepEqual(h.proof().saves, []);
    assert.deepEqual(h.proof().closed, []);
    assert(h.proof().orig);
  }
  for (const [edit, error] of [
    [{ key: "A", dxMm: 50 }, "overlap"],
    [{ key: "A", dyMm: -80 }, "outside"],
  ] as const) {
    const h = harness();
    const o = h.apply([edit]);
    assert.equal(o.error?.code, error, JSON.stringify(o));
    assert.deepEqual(h.protectedOriginal().saves, []);
  }
});
test("커서·영역 문자·잠금·혼합 서식·링크·대형 캔버스·비저장·중복 대상은 선택 읽기에서 중단한다", () => {
  for (const [prep, error] of [
    ["work.selection=[]", "selection"],
    ["work.selection={typename:'TextRange',length:2}", "selection"],
    ["business.kind='area'", "text"],
    ["business.orientation=TextOrientation.VERTICAL", "text"],
    ["layer.locked=true", "layer"],
    ["flags.substitute=true", "mixed"],
    ["work.placedItems.push({})", "linked"],
    ["work.scaleFactor=10", "board"],
    ["work.saved=false", "saved"],
    ["work.selection=[business,business]", "identity"],
    ["business.x=-100", "outside"],
    ["app.version='23'", "version"],
  ] as const) {
    const h = harness({}, prep);
    assert.equal(h.call(inspect).error?.code, error, prep);
    assert.deepEqual(h.proof().saves, []);
  }
});
test("실행 동의 거부·만료 시 사본도 생기지 않는다. 메뉴형 ScriptUI 역시 확인 후에만 적용한다", () => {
  for (const cancel of [1, 2]) {
    const h = harness({ cancel });
    h.run(menu);
    assert.equal(h.protectedOriginal().documents, 2);
    assert.equal(h.run("dirs.size"), 1);
    assert.deepEqual(h.proof().saves, []);
  }
  const approval = harness({ cancel: 1 });
  assert(approval.call(external).data.cancelled);
  const h = harness();
  h.run(menu);
  assert.equal(h.proof().saves.length, 1, JSON.stringify(h.proof()));
  assert(h.protectedOriginal().alerts[0].includes("복사본"));
  const expired = harness();
  assert.equal(expired.apply([{ key: "A", scale: 105 }], expired.state(), Date.now() - 2000).error.code, "stale");
  assert.equal(expired.protectedOriginal().documents, 2);
});
test("새 간판만 생성하는 허용된 컴파일 경로는 기존 문서 두 개를 유지하며 새 문서를 열어 둔다", () => {
  const b = parseKorean(example),
    job = nativeJob(b, initialPlan(b), "v001");
  const source = compose({ op: "create", folder: "/proof", stamp: "create-1", job }, "/proof/result.json");
  const h = harness();
  const out = h.call(source);
  assert(out.ok, JSON.stringify(out));
  assert.equal(out.data.operation, "create");
  assert.equal(out.data.inspection.layers.length, 3);
  assert.equal(out.data.inspection.items.length, 5);
  assert.deepEqual(h.protectedOriginal().saves, ["/proof/edit-create-1.ai"]);
  assert.equal(h.proof().documents, 3);
  const denied = harness({ cancel: 1 });
  assert(denied.call(source).data.cancelled);
  assert.deepEqual(denied.protectedOriginal().saves, []);
  const missing = harness({ noFont: true });
  assert.equal(missing.call(source).error?.code, "missingFont");
  assert.equal(missing.proof().documents, 2);
});
test("새 간판은 저장 후 읽기만 하고 글자·편집 가능 상태·화판이 달라지면 성공으로 보고하지 않는다", () => {
  const b = parseKorean(example),
    job = nativeJob(b, initialPlan(b), "v001");
  const source = compose({ op: "create", folder: "/proof", stamp: "create-1", job }, "/proof/result.json");
  const h = harness(
    {},
    "var oldDuplicate=Text.prototype.duplicate;Text.prototype.duplicate=function(){app.activeDocument.saved=false;return oldDuplicate.call(this);};"
  );
  const out = h.call(source);
  assert(out.ok, JSON.stringify(out));
  assert.equal(h.run("app.activeDocument.saved"), true);
  h.run("app.activeDocument.selection=[app.activeDocument.textFrames.find(t=>t.name==='business_name')]");
  assert.equal(h.state().selected[0]?.text?.value, "서울바른치과");
  assert.equal(h.protectedOriginal().saves.length, 1);
  for (const mutation of [
    "this.textFrames[0].contents='다른글자'",
    "this.textFrames[0].editable=false",
    "this.artboards[0].artboardRect[2]+=10",
    "this.textFrames[0].uuid='different'",
  ]) {
    const bad = harness(
      {},
      `var oldSave=Doc.prototype.saveAs;Doc.prototype.saveAs=function(){oldSave.apply(this,arguments);${mutation};};`
    );
    assert.equal(bad.call(source).error?.code, "mismatch", mutation);
    assert.equal(bad.protectedOriginal().saves.length, 1);
  }
});
test("한국어 입력과 선택용 AI 도구는 비밀값·임의 코드·모호한 대상과 문구 추측을 거부한다", () => {
  const s = describe(harness().state(), true);
  assert.deepEqual(localEdits(s, "위로 2.5mm 이동"), [{ key: "A", dyMm: -2.5 }]);
  assert.deepEqual(localEdits(s, "자간 20 줄여 줘"), [{ key: "A", tracking: -20 }]);
  assert.deepEqual(localEdits(s, "가로 가운데 정렬"), [{ key: "A", align: "centerX" }]);
  for (const request of [
    "저장하고 닫아",
    "크게 하지 마",
    "250% 키워",
    "A를 줄여줘. 새 로고 만들어 줘",
    "B를 키워",
    "전화번호 줄여줘",
  ])
    assert.throws(() => localEdits(s, request), request);
  assert.throws(() => checkEdits(s, [{ key: "A", script: "alert(1)" }]));
  assert.throws(() =>
    checkEdits(s, [
      { key: "A", scale: 105 },
      { key: "A", dxMm: 1 },
    ])
  );
  const tool = selectionTool(s, "상호 키워 줘");
  assert(!/서울바른|원본|Pretendard|레이어|sim-|source/.test(tool.text));
  for (const edit of [
    { key: "A", replace: "임의문구" },
    { key: "A", dxMm: -600 },
    { key: "A", script: "run" },
    { key: "A", scale: 5000 },
    { key: "D", scale: 90 },
  ])
    assert.throws(() => tool.accept(JSON.stringify({ edits: [edit] })));
  assert.deepEqual(tool.accept('{"edits":[{"key":"A","scale":105}]}'), { edits: [{ key: "A", scale: 105 }] });
});
test("휴대용 두 스크립트가 외부 프로그램 없이 연습 도면을 생성하고 상호 하나만 새 사본에서 조절한다", () => {
  const h = harness();
  const first = lesson(),
    second = selectionMenu();
  assert.equal(first, lesson());
  assert.equal(second, selectionMenu());
  for (const x of [first, second]) {
    assert(!/\.close\(SaveOptions|executeMenuCommand|eval\(|new Socket|\.execute\(/.test(x));
  }
  h.run(first);
  const created = h.protectedOriginal();
  assert.equal(created.saves.length, 1, JSON.stringify(created.alerts));
  assert.equal(created.documents, 3);
  assert.equal(created.exportsLog.length, 1);
  h.run(
    "var sampleDoc=app.activeDocument,sampleName=sampleDoc.textFrames.find(t=>t.name==='business_name'), sampleSize=sampleName.textRange.characterAttributes.size;sampleDoc.selection=[sampleName];"
  );
  assert.equal(h.state().selected[0]?.text?.value, "서울바른치과");
  h.run(second);
  const edited = h.protectedOriginal();
  assert.equal(edited.documents, 4, JSON.stringify(edited.alerts));
  assert.equal(edited.saves.length, 2, JSON.stringify(edited.alerts));
  assert.equal(edited.exportsLog.length, 3);
  assert(h.run("sampleDoc.saved && sampleName.textRange.characterAttributes.size === sampleSize"));
  assert(
    h.run(
      "Math.abs(app.activeDocument.textFrames.find(t=>t.name==='business_name').textRange.characterAttributes.size-sampleSize*1.05)<0.001"
    )
  );
  assert(h.run("app.activeDocument.textFrames.some(t=>t.contents==='02-0000-0000')"));
  assert(h.run("[...files.keys()].filter(s=>s.endsWith('/receipt.json')).length===2"));
  for (const flags of [{ cancel: 1 }, { skipFolder: true }, { noFont: true }]) {
    const stop = harness(flags);
    stop.run(first);
    assert.equal(stop.protectedOriginal().saves.length, 0);
  }
});
test("실행용 브리지는 무단 덮어쓰기를 차단하고 PowerShell 단일 호출과 기존 정책을 유지한다", () => {
  const ps = readFileSync(".work/mcp/illustrator-scripts/run-jsx.ps1", "utf8");
  assert(!ps.includes("\r\r"));
  assert.equal(ps.split(".DoJavaScriptFile(").length, 2);
  assert.match(ps, /GetActiveObject\('Illustrator\.Application'\)/);
  for (const file of ["com-adapter", "applescript-adapter"]) {
    const code = readFileSync(".work/mcp/dist/illustrator/bridge/" + file + ".js", "utf8");
    assert(!code.includes("ExecutionPolicy") && !code.includes("Bypass"));
    assert.match(code, /flag: "wx"/);
  }
});

test("합성 도면에 있는 실제 베지어 그룹과 한글, 전화번호의 위치를 한 요청에서 선택적으로 조절한다", () => {
  const h = harness();
  h.run(lesson());
  h.run(
    "var trial=app.activeDocument;trial.selection=trial.pageItems.filter(it=>['TextFrame','GroupItem'].includes(it.typename));"
  );
  const s = h.state();
  assert.equal(s.selected.length, 3);
  const ops = localEdits(
    describe(s, true),
    "상호명은 5% 키우고 왼쪽 로고는 10% 줄여 줘. 전화번호는 오른쪽 3mm 옮겨 줘."
  );
  const edited = h.apply(ops, s);
  assert(edited.ok, JSON.stringify(edited.error));
  assert.equal(edited.data.edited.length, 3);
  assert.equal(h.protectedOriginal().documents, 4);
  assert.equal(h.proof().saves.length, 2);
  assert.equal(h.proof().exportsLog.length, 3);
});
