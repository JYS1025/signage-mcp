import { test } from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { executePlan } from "#mcp/mcp/tools/design.js";
import { createContext } from "#mcp/server.js";
import { MockAdapter } from "#mcp/illustrator/bridge/mock-adapter.js";
import { loadConfig } from "#mcp/config/index.js";
import { loadScriptLibrary, ALLOWED_OPS, toJsxLiteral } from "#mcp/illustrator/bridge/script-builder.js";
import { analyzeBrief } from "#mcp/design-engine/planner/planner.js";
import { PlanCompiler, compilePlan } from "#mcp/design-engine/compiler.js";
import { validatePlan } from "#mcp/design-engine/validator/validate.js";
import { PathPolicy } from "#mcp/utils/paths.js";
import { example, parseKorean } from "../src/brief.js";
import { initialPlan } from "../src/design.js";
import { shape } from "../src/font.js";

const raw = loadScriptLibrary();
const plan = initialPlan(parseKorean(example));
test("상류 JSX 라이브러리가 실제로 등록한 131개 연산과 허용 목록 일치", () => {
  const names: string[] = JSON.parse(runInNewContext(raw + "; JSON.stringify(Object.keys(MCP.ops))"));
  assert.equal(names.length, 131);
  assert.deepEqual(new Set(names), ALLOWED_OPS);
  assert.equal(raw.includes(readFileSync("vendor/Illustrator-MCP/illustrator-scripts/design.jsx", "utf8")), true);
});
test("상류 영문 planner는 한국어 예시의 업종·규격을 추출하지 못함", () => {
  const result = analyzeBrief(example);
  assert.equal(result.category, "poster");
  assert.equal(result.size, undefined);
});
test("상류 정렬에서 참조 객체가 point text이면 0.55em 폭을 사용", () => {
  const text = plan.elements.at(-1)!;
  assert(text.type === "text");
  const compiler = new PlanCompiler(plan);
  compiler.element({ ...text, x: 0, y: 0 });
  const rect = compiler.element({
    type: "rect",
    name: "ref",
    x: 0,
    y: 0,
    layer: text.layer,
    width: 5,
    height: 1,
    align: { relativeTo: text.name, horizontal: "right", offsetX: 0, offsetY: 0 },
  });
  assert.equal(Number(rect.x) + 5, text.content.length * text.fontSize * 0.55);
  assert(shape(text.content, text.fontSize, text.tracking!).width > Number(rect.x) * 1.5);
});
test("상류 validatePlan과 compilePlan은 16,383pt 초과 설계도 통과시킴", () => {
  const large = { ...plan, document: { ...plan.document, width: 28000 } };
  assert(validatePlan(large).valid);
  assert.equal(compilePlan(large).width, 28000);
  assert.equal(compilePlan(large).stopOnError, false);
});
test("상류 검증은 직접 입력한 이름 중복을 거부하나 자동 생성 Background와의 충돌은 허용", () => {
  const logo = plan.elements[0]!;
  assert(!validatePlan({ ...plan, elements: [...plan.elements, logo] }).valid);
  const collision = { ...plan, elements: [...plan.elements, { ...logo, name: "Background" }] };
  assert(validatePlan(collision).valid);
  assert.equal(compilePlan(collision).elements.filter((e) => e.name === "Background").length, 2);
});
test("상류 executePlan은 실패 객체가 있어도 저장 요청을 전달함 · 디스크 저장 없는 Mock", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "signage-audit-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const adapter = new MockAdapter();
  adapter.on("execute_plan", () => ({
    document: { name: "fake" },
    built: [],
    failed: [{ name: "business_name", message: "failed" }],
  }));
  adapter.on("inspect_document", () => ({ items: [] }));
  const ctx = createContext(loadConfig({ ILLUSTRATOR_ADAPTER: "mock", ALLOWED_PATHS: dir }, []), adapter);
  const out = await executePlan(ctx, plan, { preview: false, saveAs: "never-written.ai" });
  assert(out.warnings?.some((w) => w.includes("failed")));
  assert.equal(adapter.calls.at(-1)?.op, "save_document_as");
  assert.equal(existsSync(join(dir, "never-written.ai")), false);
});
test("상류 inspect_document는 deep=true + limit에서 잘려도 truncated=false", () => {
  const source =
    raw +
    `
    var layer={name:"L",typename:"Layer",layers:[],pageItems:[]};
    var doc={artboards:[],layers:[layer],pageItems:layer.pageItems,swatches:[],symbols:[],placedItems:[],rasterItems:[],textFrames:[]};
    doc.artboards.setActiveArtboardIndex=function(){};
    doc.artboards.getActiveArtboardIndex=function(){return 0;};
    doc.artboards.push({name:"ab",artboardRect:[0,0,10,-10]});
    var app={documents:[doc],activeDocument:doc}, CoordinateSystem={}, DocumentColorSpace={CMYK:1};
    for (var n=0;n<3;n++)layer.pageItems.push({name:"dup",parent:layer,typename:"Other",uuid:"ID"+n});
    var a=MCP.ops.inspect_document({limit:1,deep:true}), b=MCP.ops.inspect_document({limit:1,deep:false});
    var duplicate=MCP.find(doc,{name:"dup"}).length, single=MCP.find(doc,{uuid:"ID0"}).length;
    JSON.stringify([a.items.length,a.truncated,b.truncated,duplicate,single]);`;
  assert.deepEqual(JSON.parse(runInNewContext(source)), [1, false, true, 3, 1]);
});
test("데이터 문자열은 한글, 줄 구분자와 따옴표를 보존", () => {
  const value = '한글 " \\\\ \u2028 \u2029 ';
  const literal = toJsxLiteral(value);
  assert(!/[^\x00-\x7F]/.test(literal));
  assert.equal(JSON.parse(literal), value);
});
test("복사본 경로 패치 · 다른 루트와 드라이브 표기 거부", () => {
  const policy = new PathPolicy([process.cwd()]);
  assert.throws(() => policy.resolve("../x.ai"));
  assert.throws(() => policy.resolve("C:\\Windows\\x.ai"));
  assert.throws(() => policy.resolve("//server/share/x.ai"));
  assert.equal(policy.resolve("한글/x.ai"), join(process.cwd(), "한글/x.ai"));
});
