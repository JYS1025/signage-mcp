import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { loadScriptLibrary } from "#mcp/illustrator/bridge/script-builder.js";
import { shape } from "../src/font.js";
import { extract, hierarchy } from "../src/reference.js";

const code =
  readFileSync("tests/illustrator-dom.js", "utf8") +
  "\n" +
  loadScriptLibrary() +
  "\n" +
  readFileSync("jsx/signage.jsx", "utf8") +
  "\n" +
  readFileSync("jsx/inventory.jsx", "utf8");
function scan(setup: string, limits = {}) {
  const raw = runInNewContext(
    code +
      `
const doc=new Doc("RGB",1000,250),layer=doc.layers[0],pages=[];
${setup}
const summary=Sign.inventory(doc,limits,(items,i)=>{ if(i!==pages.length)throw Error("page order");pages.push(items);});
JSON.stringify({pages,summary});
`,
    { limits, flags: {}, measure: shape },
    { timeout: 4000 }
  );
  return JSON.parse(raw);
}
test("새 JSX 전체 검사 · 5,103개 객체를 256행씩 나누고 중단 시 누락을 알림", () => {
  const setup = `for(let i=0;i<5103;i++){const p=new Path(layer);p.rect={x:0,y:0,width:1,height:1};}`;
  const all = scan(setup);
  assert.equal(all.summary.items, 5103);
  assert.equal(all.summary.truncated, false);
  assert.equal(all.summary.pages, 20);
  assert.equal(all.pages[0].length, 256);
  assert.equal(all.pages.at(-1).length, 240);
  const part = scan(setup, { maxItems: 5000 });
  assert.equal(part.summary.truncated, true);
  assert.equal(part.summary.items, 4999);
  assert.throws(() => scan(setup, { pageSize: 5001 }), /Invalid inventory/);
});

test("새 JSX 전체 검사 · 하위 레이어, 그룹·복합 패스, 별색 농도, 서식 구간", () => {
  const setup = `
const sub=new Layer(layer),group=new Group(sub);
const comp=new Item(group,"CompoundPathItem");
comp.pathItems=comp.pageItems=[];
const path=new Path(comp);path.filled=true;path.rect={x:20,y:20,width:10,height:10};
path.fillColor={typename:"SpotColor",spot:{name:"검증색",color:{typename:"CMYKColor",cyan:71,magenta:21,yellow:3,black:8}},tint:61};
const text=new Text(group);
text.contents="서울바른치과";
text.textRange.characterAttributes={textFont,size:90,tracking:0,fillColor:path.fillColor};
const normal=text.textRange,emph={characterAttributes:{...normal.characterAttributes,tracking:20}};
Object.defineProperty(text,"characters",{value:[normal,normal,emph,emph,emph,emph]});
Object.defineProperty(doc,"pageItems",{value:[group,text,comp,path]});
layer.pageItems.push(path);
`;
  const result = scan(setup, { pageSize: 2 });
  assert.equal(result.summary.layers, 2);
  assert.equal(result.summary.items, 4);
  assert.equal(result.summary.truncated, false);
  assert.equal(result.summary.pages, 3);
  const rows = result.pages.flat();
  assert.equal(rows[2].item.type, "GroupItem");
  assert.equal(rows[3].item.runs[1].length, 4);
  assert.equal(rows[3].item.runs[1].offset, 2);
  assert.equal(rows[3].item.runs[1].attributes.tracking, 20);
  assert.equal(rows[4].item.type, "CompoundPathItem");
  assert.equal(rows[5].parent, rows[4].id);
  assert.equal(rows[5].item.fill.tint, 61);
  assert.equal(rows[5].item.fill.base.c, 71);
  const fixture = extract({
    id: "inventory-1",
    provenance: "fixture",
    layers: hierarchy(result),
    artboardPt: [1000, 250],
    workingScale: null,
    declaredCount: 4,
    truncated: false,
  });
  assert.equal(fixture.observed.elements[1]?.runs?.[1]?.attributes.tracking, 20);
  assert.equal(fixture.observed.elements[3]?.fill?.tint, 61);
  assert.equal(fixture.observed.elements[3]?.path.length, 4);
  const broken = structuredClone(result);
  broken.pages[1][1].parent = "lost";
  assert.throws(() => hierarchy(broken), /연결/);
  assert.throws(() => hierarchy({ ...result, pages: result.pages.slice(1) }));
  assert.equal(scan(setup, { maxChars: 5 }).summary.truncated, true);
  assert.equal(scan(setup + "path.uuid=comp.uuid;").summary.truncated, true);
});
