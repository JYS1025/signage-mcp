// Test the assembled ES3 on the in-memory Illustrator DOM. The mocked File never touches disk.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { compose } from "../dist/src/illustrator/script.js";
import { shape } from "../dist/src/font.js";
import { pathBox } from "../dist/src/render.js";
import { nativePage, fromNative } from "../dist/src/catalog/artwork.js";

const dom = ["illustrator-dom", "assistant-dom"].map((f) => readFileSync("tests/" + f + ".js", "utf8")).join("\n");
function harness({ flags = {}, prep = "", extra = false } = {}) {
  const ctx = createContext({ flags, measure: shape, curveBox: pathBox });
  const run = (s) => runInContext(s, ctx, { timeout: 3800 });
  run(dom + (extra ? "" : "\napp.documents.shift();") + "\n" + prep);
  const args = JSON.parse(run("JSON.stringify([{path:file.fsName,bytes:file.length}])"));
  const task = (files = args, until) => compose({ op: "study", files }, "/proof/result.json", until);
  const review = (files, until) => JSON.parse(run(task(files, until)));
  const state = () =>
    JSON.parse(
      run(
        "JSON.stringify({saves,closed,exportsLog,questions,selected:work.selection[0]===business,unchanged:files.get(file.fsName)===untouched,coords:app.coordinateSystem,count:app.documents.length})"
      )
    );
  return { run, args, task, review, state };
}
test("실제 조립된 검토 JSX는 격리한 창의 상호 서식·계층·CMYK를 읽고 문구·경로를 결과에서 제거한다", () => {
  const h = harness({
    prep: `
    layer.name="고객사 비공개 명칭";
    work.artboards.unshift({artboardRect:[0,0,888,-222]});
    work.artboards.getActiveArtboardIndex=()=>1;
    work.artboards.setActiveArtboardIndex=()=>{throw Error("artboard changed")};
    const cluster=new Group(layer);
    drop(layer.pageItems,logo);
    logo.parent=cluster;cluster.pageItems.push(logo);
    logo.filled=true;logo.fillColor={typename:"CMYKColor",cyan:81,magenta:15,yellow:24,black:3};
    logo.stroked=true;logo.strokeWidth=1.5;
    business.textRange.characterAttributes.tracking=-21;
    phone.hidden=true;
  `,
  });
  const script = h.task();
  assert.doesNotMatch(
    script,
    /app\.open\(|\.close\(SaveOptions|\.saveAs\(|\.activate\(|\.selection\s*=|setActiveArtboardIndex\(/
  );
  const out = h.review();
  assert(out.ok, JSON.stringify(out.error));
  const board = fromNative(nativePage.parse(out.data.boards[0]));
  assert.equal(board.page, 2);
  assert.equal(board.pages, 2);
  assert.equal(board.textCount, 1);
  const logo = board.nodes.find((n) => n.fill?.[0] === "CMYK");
  assert.equal(board.nodes[logo.parent].kind, "group");
  assert.deepEqual(logo.fill, ["CMYK", 81, 15, 24, 3]);
  assert.equal(logo.strokePt, 1.5);
  assert.equal(board.frames[0].tracking, -21);
  assert.equal(board.frames[0].font, "Pretendard-ExtraBold");
  assert.doesNotMatch(JSON.stringify(out), /원본|같은 이름|고객사|서울바른치과|02-0000|\/source|\/proof/);
  const state = h.state();
  assert(state.selected && state.unchanged);
  assert.equal(state.coords, "original");
  assert.deepEqual(state.exportsLog, ["/proof/art-0.png"]);
  assert.deepEqual(state.saves, []);
  assert.deepEqual(state.closed, []);
  assert.equal(state.count, 1);
  assert.equal(state.questions.length, 1);
});
test("승인 거절·다른 창·파일명만 같은 타 경로·링크·만료·기존 미리보기는 도면 접근을 제한한다", () => {
  const cancelled = harness({ flags: { cancel: 1 } });
  assert.deepEqual(cancelled.review().data, { cancelled: true });
  assert.deepEqual(cancelled.state().exportsLog, []);
  for (const [options, reason] of [
    [{ extra: true }, "studySet"],
    [{ prep: "work.saved=false;" }, "saved"],
    [{ prep: "work.placedItems.push({});" }, "linked"],
    [{ prep: "work.artboards[0].artboardRect=[0,0,100,-300];" }, "studyBoard"],
    [{ prep: 'files.set("/proof/art-0.png","keep");' }, "destination"],
  ]) {
    const h = harness(options);
    assert.equal(h.review().error.code, reason);
    const state = h.state();
    assert.deepEqual(state.exportsLog, []);
    assert.deepEqual(state.saves, []);
    assert.deepEqual(state.closed, []);
    assert(state.unchanged && state.selected);
  }
  const h = harness();
  assert.equal(h.review([{ ...h.args[0], path: "/other/원본.ai" }]).error.code, "studySet");
  assert.equal(h.review([{ ...h.args[0], bytes: 1 }]).error.code, "studySet");
  assert.equal(h.review(h.args, 1).error.code, "stale");
  assert.deepEqual(h.state().exportsLog, []);
});
test("혼합 서식과 마스크 안쪽의 문자는 글꼴 근거로 사용하지 않는다", () => {
  const h = harness({
    prep: `
   Object.defineProperty(business,"characters",{get:()=>[business.textRange,{characterAttributes:{...business.textRange.characterAttributes,tracking:80}}]});
   const g=new Group(layer);g.clipped=true;
   drop(layer.pageItems,phone);phone.parent=g;g.pageItems.push(phone);`,
  });
  const o = h.review();
  const page = fromNative(nativePage.parse(o.data.boards[0]));
  assert.equal(page.textCount, 1);
  assert.equal(page.frames.length, 0);
  assert(page.nodes.some((n) => n.kind === "masked"));
});
test("열어 둔 순서와 파일 순서가 달라도 경로로 연결하고 한 파일이라도 다르면 내보내지 않는다", () => {
  const h = harness({
    prep: `const copy=new Doc("RGB",1600,360);
   copy.layers[0].pathItems.rectangle(-10,10,12,18);
   const f2=new File("/source/또다른사본.ai");copy.saveAs(f2);saves.length=0;`,
  });
  const other = { path: "/source/또다른사본.ai", bytes: h.run("f2.length") };
  assert.equal(h.review([{ ...other, path: "/source/test.ai" }, ...h.args]).error.code, "studySet");
  assert.deepEqual(h.state().exportsLog, []);
  const result = h.review([other, ...h.args]);
  assert.deepEqual(
    result.data.boards.map((i) => [i.index, i.widthPt]),
    [
      [0, 1600],
      [1, 1200],
    ]
  );
  assert.deepEqual(h.state().exportsLog, ["/proof/art-0.png", "/proof/art-1.png"]);
  assert.deepEqual(h.state().saves, []);
  assert.deepEqual(h.state().closed, []);
  assert.equal(h.state().count, 2);
});
