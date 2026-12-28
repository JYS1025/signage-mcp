import test from "node:test";
import assert from "node:assert/strict";
import fs, {
  appendFileSync,
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { join } from "node:path";
import { PDFDocument, StandardFonts, setTextRenderingMode, TextRenderingMode } from "pdf-lib";
import { artworkFixture, fixtureNames, seedDrawings } from "../scripts/artwork-fixtures.mjs";
import { bundleKey, scratch } from "../scripts/workspace.mjs";
import { prepareReferences } from "../scripts/chat-workspace.mjs";
import { readOutput } from "../dist/src/catalog/artwork-reader.js";
import { attachStructure, nativePage, safeFont } from "../dist/src/catalog/artwork.js";
import { decodeArtwork } from "../dist/src/catalog/decode.js";
import { learningInput, localInput, LocalSkillSession } from "../dist/src/catalog/local-study.js";
import { Catalog } from "../dist/src/catalog/catalog.js";
import { Journal } from "../dist/src/learning/journal.js";
import { verifyGuide } from "../dist/src/learning/guide.js";
import { SkillShelf } from "../dist/src/catalog/lab.js";
import { SignageSession } from "../dist/src/illustrator/session.js";
import { MemorySession } from "../dist/src/learning/memory.js";

const parent = scratch("study-artwork");
const prep = { action: "prepare", category: "dental_clinic", kind: "wall", format: "ai" };
const read = (area, name) => readFileSync(join(area, name), "utf8");
const pin = (area, name) => Number(/번호 (\d{6})/.exec(read(area, name))[1]);
const json = (area, name) => JSON.parse(read(area, name));
const ids = [1, 2, 3, 4, 5, 6];
function scenario(reader) {
  const home = mkdtempSync(join(parent, "batch-"));
  prepareReferences(home);
  const root = join(home, "References");
  let calls = 0;
  const model = {
    async encode() {
      calls++;
      return {
        vector: Array.from({ length: 512 }, (_, i) => Number(i === 0)),
        margins: { emphasis: 0.02, simplicity: 0.02, temperature: 0.03, variety: 0.008 },
      };
    },
  };
  return {
    root,
    folder: join(root, "치과"),
    calls: () => calls,
    model,
    session: new LocalSkillSession(root, model, reader),
  };
}

// The directory, handles and files are private to this one synthetic test. Present
// virtual AI filenames to the scanner, while every file on disk remains a real PDF.
function aiFileView(t, directory) {
  const paths = new Map(
    readdirSync(directory)
      .filter((n) => n.endsWith(".pdf"))
      .map((n) => [join(directory, n.replace(/\.pdf$/, ".AI")), join(directory, n)])
  );
  const real = fs.readdirSync;
  t.mock.method(fs, "readdirSync", (dir, ...args) =>
    dir === directory ? real(dir, ...args).map((n) => n.replace(/\.pdf$/, ".AI")) : real(dir, ...args)
  );
  for (const method of ["lstatSync", "openSync"]) {
    const actual = fs[method];
    t.mock.method(fs, method, (p, ...args) => actual(paths.get(p) ?? p, ...args));
  }
  syncBuiltinESMExports();
  t.after(() => {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  });
}
test("PNG 기본과 이전 판에는 AI 묵시 전환, 경로와 추가 조작이 없다", async () => {
  assert(!localInput.safeParse(prep).success);
  assert(learningInput.safeParse(prep).success);
  const { session, folder, root } = scenario();
  writeFileSync(join(folder, "하나.pdf"), "gone");
  for (const bad of [
    { path: "/tmp" },
    { format: "all" },
    { recursive: true },
    { code: 123456 },
    { source: "desktop" },
    { script: "hello" },
    { includePreview: true },
  ])
    await assert.rejects(session.invoke({ ...prep, ...bad }));
  await assert.rejects(session.invoke({ ...prep, format: undefined }), /PNG/);
  await assert.rejects(new LocalSkillSession(root).invoke(prep), /학습판/);
  await assert.rejects(session.invoke(prep), /AI 사본/);
  assert.equal(readdirSync(root).length, 4);
});
test("한글 PDF 출력면은 pt와 경로 명령, 글꼴을 구분하며 문자와 임의 글꼴 문자열은 남기지 않는다", async () => {
  const [entry] = await readOutput(await artworkFixture([fixtureNames[0]]));
  const { board: b, structure: s } = entry;
  attachStructure(b, s);
  assert.equal(s.textCount, 1);
  assert.equal(s.vectorCount, 2);
  assert.equal(s.imageCount, 0);
  // Upper edge measured from the top, 225 - (112 + 49).
  assert.deepEqual(s.pathBoxes, [
    [0, 0, 1000, 225],
    [61, 64, 98, 98],
  ]);
  assert.equal(s.incompletePathBoxes, false);
  assert.equal(b.observed.unit, "pdf-pt");
  assert.deepEqual(b.observed.titleStyle, { font: "Pretendard-ExtraBold", typeRatio: 0.5333, source: "pdf" });
  assert(!JSON.stringify(s).includes(fixtureNames[0]));
  assert.equal(safeFont("ABCDEF+NotoSansKR-Bold"), "NotoSansKR-Bold");
  for (const bad of ["**open**", "../file", "font\n# title", "@example.com", "B".repeat(65)])
    assert.equal(safeFont(bad), undefined);
  const [v] = await decodeArtwork(await artworkFixture([""], true));
  attachStructure(v.board, v.structure);
  assert.equal(v.structure.vectorCount, 8);
  assert.equal(v.structure.textCount, 0);
  assert.equal(v.board.observed.titleStyle, undefined);
  delete b.observed.titleStyle;
  attachStructure(b, { ...s, frames: [...s.frames, ...s.frames] });
  assert.equal(b.observed.titleStyle, undefined);
  attachStructure(b, { ...s, frames: [...s.frames, { sizePt: 16, box: [473, 90, 31, 22] }] });
  assert.equal(b.observed.titleStyle, undefined);
});
test("끊긴 저장과 잘못된 참조 위치는 복구하지 않고 숨은 OCR 문자로 상호 글꼴을 정하지 않는다", async () => {
  const full = await artworkFixture([fixtureNames[0]]);
  const incomplete = full.subarray(0, full.lastIndexOf("startxref"));
  await assert.rejects(readOutput(incomplete));
  await assert.rejects(decodeArtwork(Buffer.concat([incomplete, Buffer.from("startxref\n15\n%%EOF")])));
  const doc = await PDFDocument.load(full);
  const p = doc.getPage(0);
  p.pushOperators(setTextRenderingMode(TextRenderingMode.Invisible));
  p.drawText("OCR", { font: await doc.embedFont(StandardFonts.Helvetica), size: 14, x: 12, y: 80 });
  const [{ board, structure }] = await readOutput(Buffer.from(await doc.save()));
  assert(structure.ambiguousText && structure.textCount > 1);
  attachStructure(board, structure);
  assert(board.estimated.title);
  assert.equal(board.observed.titleStyle, undefined);
});
test("PDF가 없는 경고 페이지, 손상, 25면, 처리 시간 초과는 학습하지 않는다", async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([1100, 250]);
  page.drawText("This is an Adobe Illustrator File that was saved without PDF Content.", {
    font: await doc.embedFont(StandardFonts.Helvetica),
    size: 18,
    x: 80,
    y: 110,
  });
  await assert.rejects(decodeArtwork(Buffer.from(await doc.save())));
  for (let i = 0; i < 24; i++) doc.addPage([900, 200]);
  await assert.rejects(decodeArtwork(Buffer.from(await doc.save())));
  for (const data of ["%!PS-Adobe", "%PDF- truncated"]) await assert.rejects(readOutput(Buffer.from(data)));
  await assert.rejects(readOutput(await artworkFixture([""], true), 1));
});
test("한 파일의 여섯 출력면과 고장난 파일은 스킬 6건이 되지 않는다", async (t) => {
  const { session, root, folder, calls } = scenario();
  writeFileSync(join(folder, "여러면.pdf"), await artworkFixture(fixtureNames));
  writeFileSync(join(folder, "구형.pdf"), "%!PS-Adobe");
  aiFileView(t, folder);
  const result = await session.invoke(prep);
  assert.equal(result.stage, "insufficient");
  const area = join(root, result.folder);
  const list = read(area, "목록.txt");
  assert.match(list, /PDF 호환 내용/);
  assert.doesNotMatch(list, /검토번호 \d/);
  assert.equal(json(area, "구조.json").cards.length, 6);
  assert(!existsSync(join(area, "library.sqlite")));
  assert.equal(calls(), 0);
});
test("가상 AI 입력 → 6개 파일에서 면 선택 → 승인·저장 → 새 대화에서 글꼴 대조 → 구조가 달라지면 중단", async (t) => {
  const { session, root, folder, model, calls } = scenario();
  const files = await seedDrawings(folder);
  writeFileSync(files[0], await artworkFixture(["샘플다른치과", fixtureNames[0], "조금짧은이름"]));
  aiFileView(t, folder);
  const begin = await session.invoke(prep);
  assert.equal(begin.stage, "review");
  const area = join(root, begin.folder);
  const code = pin(area, "목록.txt");
  assert.equal(calls(), 0);
  assert.equal(json(area, "구조.json").cards.length, 8);
  assert(!existsSync(join(area, "library.sqlite")));
  await assert.rejects(session.invoke({ action: "study", code, approved: ids }), /파일당/);
  const study = await session.invoke({ action: "study", code, approved: [2, 4, 5, 6, 7, 8] });
  assert.equal(study.stage, "candidate");
  assert.equal(calls(), 6);
  const proposal = read(area, "후보.txt");
  const cited = [...proposal.matchAll(/(\d+)번/g)].map((m) => Number(m[1]));
  assert.deepEqual([...new Set(cited)].sort(), [2, 4, 5, 6, 7, 8]);
  assert.match(proposal, /상호 글꼴.+Pretendard-ExtraBold/);
  assert.doesNotMatch(proposal, /상호 자간/);
  const saveCode = pin(area, "후보.txt");
  await assert.rejects(session.invoke({ action: "save", code: saveCode, keys: ["tracking"] }), /저장 가능/);
  const done = await session.invoke({ action: "save", code: saveCode, keys: ["font", "typeRatio"] });
  assert.equal(done.applied, false);
  assert.doesNotMatch(
    JSON.stringify({ begin, study, done }),
    /fixture|Pretendard|\.AI|\.pdf|서울바른|data:image|[0-9]{6}/i
  );
  const c = new Catalog(area);
  try {
    const entries = c.entries();
    assert.equal(entries.length, 6);
    assert(entries.every((e) => e.format === "ai" && e.observed.unit === "pdf-pt" && e.review.allowLearning));
    const page2 = entries.find((e) => e.page === 2);
    assert(page2 && c.hasFile("local", page2.sha));
    const [dir] = readdirSync(join(area, "DesignSkills"));
    const stored = json(join(area, "DesignSkills", dir), "rules.json");
    assert.equal(stored.evidence.filter((e) => e.split === "검증").length, 2);
    assert.equal(stored.evidence.length, 6);
    assert.deepEqual(
      new SkillShelf(c, true).load(stored.record.id).rules.map((r) => r.key),
      ["font", "typeRatio"]
    );
  } finally {
    c.close();
  }
  const [entry] = new Journal(root).read().live;
  verifyGuide(root, entry.value);
  const c2 = new SignageSession({}, false, undefined, new MemorySession(root, model));
  await c2.invoke("signage_plan_new", {
    form: {
      category: "dental_clinic",
      businessName: "새봄연습치과",
      productionWidthMm: 4000,
      productionHeightMm: 900,
    },
  });
  const req = { action: "suggest", source: "draft", kind: "wall", guide: begin.folder };
  const comparison = await c2.learn(req);
  const report = read(join(root, comparison.folder), "추천.txt");
  assert.match(report, /상호 글꼴.*현재 Pretendard-ExtraBold/);
  assert.match(report, /상호 글자 크기 비율.*53\.3%/);
  assert.doesNotMatch(report, /상호 자간/);
  appendFileSync(join(area, "구조.json"), "!");
  await assert.rejects(c2.learn(req), /바뀌/);
});

test("Illustrator 사본의 활성 면·트리·색과 문자 자간을 유지하고 승인된 자료만 저장", async (t) => {
  const previews = [];
  const { session, root, folder } = scenario(async (input) => {
    assert.equal(input.length, 6);
    assert(input.every((row) => row.path.startsWith(folder + "/") && row.path.endsWith(".AI")));
    return previews.map((preview, i) => ({
      preview,
      info: nativePage.parse({
        index: i,
        page: 2,
        pages: 3,
        widthPt: 1000,
        heightPt: 225,
        bytes: preview.length,
        width: 900,
        nodes: [
          { parent: -1, kind: "layer" },
          { parent: 0, kind: "group", box: [180, 38, 640, 128] },
          {
            parent: 1,
            kind: "text",
            box: [210, 58, 620, 108],
            fill: ["CMYK", 96, 55, 15, 5],
            style: { font: "Test-Bold", sizePt: 120, tracking: -25 },
          },
        ],
      }),
    }));
  });
  const files = await seedDrawings(folder);
  for (const file of files) previews.push((await decodeArtwork(readFileSync(file)))[0].board.preview);
  const hashes = files.map((f) => readFileSync(f));
  aiFileView(t, folder);
  const result = await session.invoke({ ...prep, format: "illustrator" });
  assert.equal(result.stage, "review");
  const area = join(root, result.folder);
  const card = json(area, "구조.json").cards[0];
  assert.equal(card.observed.page, 2);
  assert.equal(card.observed.nodes[2].parent, 1);
  assert.deepEqual(card.observed.nodes[2].fill, ["CMYK", 96, 55, 15, 5]);
  assert.equal(card.estimated.matchedStyle.tracking, -25);
  const studied = await session.invoke({ action: "study", code: pin(area, "목록.txt"), approved: ids });
  assert.equal(studied.stage, "candidate");
  assert.match(read(area, "후보.txt"), /상호 자간.*-25 ± 15/);
  await session.invoke({ action: "save", code: pin(area, "후보.txt"), keys: ["tracking"] });
  const [g] = new Journal(root).read().live;
  assert.equal(g.value.metrics[0].target, -25);
  assert.equal(g.value.metrics.length, 1);
  for (const [index, file] of files.entries()) assert.deepEqual(readFileSync(file), hashes[index]);
});
test("객체 검토 취소·사본 교체·링크는 PNG나 PDF로 우회하지 않는다", async (t) => {
  const { session, root, folder } = scenario(async () => null);
  const pdf = join(folder, "테스트.pdf");
  writeFileSync(pdf, "%!PS-Adobe");
  aiFileView(t, folder);
  const before = bundleKey(root);
  const req = { ...prep, format: "illustrator" };
  assert.equal((await session.invoke(req)).stage, "cancelled");
  assert.equal(bundleKey(root), before);
  const altered = new LocalSkillSession(root, {}, async () => {
    appendFileSync(pdf, "changed");
    return [];
  });
  await assert.rejects(altered.invoke(req), /바뀌/);
  assert.equal(readdirSync(root).length, 4);
  assert(
    !nativePage.safeParse({
      index: 0,
      page: 1,
      pages: 1,
      bytes: 19,
      width: 480,
      widthPt: 140,
      heightPt: 40,
      nodes: [{ kind: "layer", parent: 0 }],
    }).success
  );
});
test("도면 검사에서 하위 폴더, 링크, 빈 파일, 40개 초과 및 다른 형식은 거부", async () => {
  const { session, folder } = scenario();
  const inFolder = join(folder, "하위");
  mkdirSync(inFolder);
  writeFileSync(join(inFolder, "a.pdf"), "%PDF-");
  const pdf = { ...prep, format: "pdf" };
  await assert.rejects(session.invoke(pdf), /하위/);
  symlinkSync(join(inFolder, "a.pdf"), join(folder, "link.pdf"));
  await assert.rejects(session.invoke(pdf), /링크/);
  const two = scenario();
  linkSync(join(inFolder, "a.pdf"), join(two.folder, "copy.pdf"));
  await assert.rejects(two.session.invoke(pdf), /링크/);
  const three = scenario();
  writeFileSync(join(three.folder, "0.pdf"), "");
  await assert.rejects(three.session.invoke(pdf), /일반/);
  for (let i = 1; i <= 40; i++) writeFileSync(join(three.folder, i + ".pdf"), "%PDF-");
  await assert.rejects(three.session.invoke(pdf), /1~40/);
});
