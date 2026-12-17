import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtempSync, rmSync, readFileSync, writeFileSync, appendFileSync, mkdirSync, readdirSync } from "node:fs";
import { PDFDocument, rgb } from "pdf-lib";
import { createCanvas } from "@napi-rs/canvas";
import { Catalog } from "../src/catalog/catalog.js";
import { decode } from "../src/catalog/decode.js";
import { importFolder, seedDemo } from "../src/catalog/import.js";
import { SkillShelf, study, type Focus } from "../src/catalog/lab.js";
import { classifyTool, planTool, applyDesign, queryImage } from "../src/catalog/agent.js";
import { example, parseKorean } from "../src/brief.js";
import { initialPlan, reviseName } from "../src/design.js";
import { renderLocal } from "../src/render.js";
import { hash } from "../src/checkpoint.js";
import { fieldValues } from "../src/desktop/agent.js";

const b = parseKorean(example),
  form = fieldValues(b),
  scope: Focus = { source: "local", category: b.category };
const pixel = readFileSync("examples/dental/v002/preview-1200.png");
function setup(t: TestContext) {
  const parent = mkdtempSync(join(tmpdir(), "signage-catalog-"));
  const folder = join(parent, "sources"),
    db = join(parent, "Library");
  mkdirSync(folder);
  const c = new Catalog(db);
  t.after(() => {
    c.close();
    rmSync(parent, { recursive: true, force: true });
  });
  return { folder, c, shelf: new SkillShelf(c), db };
}
async function fixture(t: TestContext) {
  const { folder, c, shelf, db } = setup(t);
  for (let n = 0; n < 8; n++) {
    const name = ["한가람", "푸른솔", "작은숲", "소나무", "우리들", "한마음", "아침빛", "파란별"][n]!;
    const v = { ...b, businessName: name + "미소치과", productionWidthMm: 3900 + n * 25 };
    const plan = reviseName(initialPlan(v), v, 0.93, 19 + n).plan;
    writeFileSync(join(folder, "합성-" + v.businessName + ".png"), renderLocal(plan, [1200]).images.get(1200)!);
  }
  const report = await importFolder(c, folder);
  assert.equal(report.added, 8);
  const noReview = shelf.study(scope);
  assert.equal(noReview.count, 0);
  for (const e of c.entries()) {
    assert.equal(e.estimated.category, "dental_clinic");
    assert(e.estimated.title);
    c.revise(e.id, {
      ...e.estimated,
      kind: "wall",
      logo: "left",
      mood: "clean",
      verified: true,
      allowLearning: true,
    });
  }
  return { c, shelf, folder, db };
}

test("헤더 검사와 JPEG·PNG 디코딩, PDF 여러 페이지 분리, 업종 추정, 원본과 PDF의 역할 분리", async () => {
  const art = createCanvas(800, 200),
    ctx = art.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, 800, 200);
  ctx.fillStyle = "#112F54";
  ctx.fillRect(145, 50, 520, 110);
  const jpg = art.toBuffer("image/jpeg", 95);
  const one = await decode(jpg, "jpeg", "카페/입간판.jpeg");
  assert.equal(one[0]?.observed.unit, "px");
  assert.equal(one[0]?.observed.tone, "light");
  assert.equal(one[0]?.estimated.category, "shop");
  assert.equal(one[0]?.estimated.kind, "standing");
  const doc = await PDFDocument.create();
  for (const title of ["Dental clinic", "Academy"]) {
    const p = doc.addPage([1000, 250]);
    p.drawText(title, { x: 100, y: 78, size: 114, color: rgb(0.1, 0.15, 0.4) });
  }
  const pdf = Buffer.from(await doc.save());
  const pages = await decode(pdf, "pdf", "examples.pdf");
  assert.deepEqual(
    pages.map((p) => p.estimated.category),
    ["dental_clinic", "academy"]
  );
  assert.equal(pages[0]?.observed.unit, "pdf-pt");
  assert.equal(pages[1]?.observed.readablePdfText, true);
  assert(pages[1]?.basis.includes("pdf-text"));
  const inconsistent = await decode(pdf, "pdf", "치과/001.pdf");
  assert.equal(inconsistent[0]?.estimated.category, "dental_clinic");
  assert.equal(inconsistent[1]?.estimated.category, "unknown");
  assert(inconsistent[1]?.basis.includes("conflicting"));
  assert.equal((await decode(jpg, "jpeg", "학원/다른치과.jpg"))[0]?.estimated.category, "unknown");
  // Simulate a PDF-compatible payload in memory only. Never create a mislabeled AI file.
  assert.equal((await decode(pdf, "ai", "compatibility")).length, 2);
  await assert.rejects(decode(Buffer.from("not a PDF"), "ai", "private"));
  await assert.rejects(decode(Buffer.from("https://example.invalid/not-an-image"), "jpg", "test"));
  const huge = Buffer.from(pixel);
  huge.writeUInt32BE(1_000_000, 16);
  await assert.rejects(decode(huge, "png", "oversize"));
});
test("폴더 중복과 누락 처리, 독립된 사본 삭제, 검색과 분류 편집, 로컬 데이터 무결성", async (t) => {
  const { c, db, folder } = setup(t);
  writeFileSync(join(folder, "서울치과 채널.png"), pixel);
  writeFileSync(join(folder, "치과 복사.png"), pixel);
  writeFileSync(join(folder, "손상본.png"), Buffer.from("bad"));
  const first = await importFolder(c, folder);
  assert.equal(first.pages, 1);
  assert.equal(first.duplicates, 1);
  assert.equal(first.issues.length, 1);
  assert(!first.externalTransfer);
  assert.deepEqual(readdirSync(db), ["library.sqlite"]);
  const next = await importFolder(c, folder);
  assert.equal(next.added, 0);
  assert.equal(next.duplicates, 2);
  assert.deepEqual(readFileSync(join(folder, "서울치과 채널.png")), pixel);
  const e = c.entries()[0]!;
  assert.equal(e.estimated.logo, "left");
  assert.deepEqual(e.observed.colors, { primary: b.primary, background: b.background, accent: b.accent });
  assert.equal(e.review, null);
  c.revise(e.id, {
    ...e.estimated,
    category: "academy",
    kind: "wall",
    tags: ["수학", "고등"],
    allowLearning: false,
    verified: true,
  });
  const result = c.page({
    query: "학원 수학",
    source: "local",
    tint: "blue",
    tone: "light",
    shape: "wide",
    logo: "left",
    kind: "wall",
    state: "reviewed",
    format: "png",
  });
  assert.equal(result.filtered, 1);
  assert.equal(result.items[0]?.estimated.category, "dental_clinic");
  assert.equal(result.items[0]?.review?.category, "academy");
  assert.equal(c.page({ state: "learning" }).filtered, 0);
  assert.equal(c.page({ query: "' OR 1=1 --" }).filtered, 0);
  const namedFolder = join(folder, "영어학원");
  mkdirSync(namedFolder);
  writeFileSync(join(namedFolder, "0001.png"), createCanvas(320, 80).toBuffer("image/png"));
  assert.equal((await importFolder(c, namedFolder)).added, 1);
  const named = c.page({ category: "academy", state: "pending" });
  assert.equal(named.items[0]?.file, "0001.png");
  assert(named.items[0]?.basis.includes("filename"));
  assert.throws(() => c.find("../../test"));
  c.db.exec("UPDATE artwork SET preview=x'0102'");
  assert.throws(() => c.find(e.id), /저장 기록/);
  c.db.exec("UPDATE artwork SET json='{}'");
  assert.throws(() => c.page({}), /저장 기록/);
});
test("한 파일의 모든 페이지 및 벡터 제외와 폴더 기록 제거는 서로 독립적이며 원본을 건드리지 않는다", async (t) => {
  const { folder, c } = setup(t);
  const pdf = await PDFDocument.create();
  for (const s of ["Dental", "Clinic"]) pdf.addPage([1024, 230]).drawText(s, { x: 120, y: 70, size: 80 });
  const path = join(folder, "간판 두 장.pdf"),
    bytes = Buffer.from(await pdf.save());
  writeFileSync(path, bytes);
  const report = await importFolder(c, folder);
  assert.equal(report.pages, 2);
  const e = c.entries()[0]!;
  c.revise(e.id, { ...e.estimated, allowLearning: false, verified: true });
  const batch = String(c.batches()[0]!.id);
  assert.throws(() => c.forgetFile("*"));
  assert.equal(c.forgetFile(e.id).removed, 2);
  assert.equal(c.entries().length, 0);
  assert.equal(c.db.prepare("SELECT count(*) AS n FROM embeddings").get()?.n, 0);
  assert.equal(c.db.prepare("SELECT count(*) AS n FROM changes").get()?.n, 0);
  assert.equal(c.batches().length, 1);
  c.forgetBatch(batch);
  assert.equal(c.batches().length, 0);
  assert.deepEqual(readFileSync(path), bytes);
  assert.equal((await importFolder(c, folder)).pages, 2);
});
test("연습 사례 20개를 분리하고 가까운 업종·배치를 우선 검색한다. 연습 결과는 등록할 수 없다", async (t) => {
  const { c, shelf } = setup(t);
  assert.equal((await seedDemo(c)).added, 20);
  assert.equal(c.page({ query: "수학 학원" }).filtered, 1);
  const list = c.page({ take: 3 }, queryImage(form));
  assert(list.items.every((i) => i.review?.category === "dental_clinic"));
  assert(list.items[0]!.match!.score >= list.items[1]!.match!.score);
  const s = shelf.study({ ...scope, source: "demo" });
  assert.equal(s.count, 8);
  assert(s.passed.length > 3);
  assert(!s.canPublish);
  assert.equal(s.status, "simulation");
  const index = shelf.discover("demo");
  const all = index.suggestions.find((x) => x.label === "치과")!;
  const walls = index.suggestions.find((x) => x.label === "치과 · 벽면 간판")!;
  assert.deepEqual([all.count, walls.count], [8, 5]);
  assert(!all.passed.includes("반복 색상 조합"));
  assert(walls.passed.includes("반복 색상 조합"));
  assert.equal(index.published, false);
  assert(!shelf.discover("local").suggestions.length);
  assert.equal(index.suggestions.find((x) => x.label === "매장")?.missing, 2);
  const proof = shelf.evidence({ scope: s.scope, study: s.id, key: "palette", page: 0 });
  assert(proof.exceptions >= 3);
  assert.equal(proof.items.length, 8);
  assert(!proof.items[0]!.match);
  assert(proof.items.at(-1)!.match);
  assert.throws(() => shelf.evidence({ scope: s.scope, study: s.id, key: "palette", page: 1 }));
  assert.throws(() => c.revise(list.items[0]!.id, list.items[0]!.review));
  assert.throws(() => shelf.publish({ study: s.id, scope: s.scope, keys: ["height"] }));
  assert.equal(shelf.study(scope).count, 0);
  const outcome = applyDesign(c, shelf, { form, item: list.items[0]!.id, colors: false });
  assert(outcome.cost <= outcome.initialCost);
  assert.equal(outcome.next.phone, form.phone);
  const ref = queryImage(form);
  assert.equal(c.page({}, ref, true).filtered, 20);
  c.add("local", "추가사례.png", "png", hash(pixel), await decode(pixel, "png", "추가사례.png"));
  const selection = c.page({}, ref, true);
  assert.equal(selection.effectiveSource, "local");
  assert.equal(selection.filtered, 1);
  assert.equal(selection.items[0]!.source, "local");
  assert.equal(c.page({ source: "demo" }, ref, true).filtered, 20);
  assert.equal(c.page({}, ref).filtered, 21);
  assert.equal(c.page({}, undefined, true).filtered, 21);
});
test("서로 다른 증거만 채택하고 홀드아웃 반례, 미확인, 크기 범위, 분류 범위를 검사한다", async (t) => {
  const { c, shelf } = await fixture(t);
  const entries = c.entries();
  const s = study(entries, scope);
  assert.equal(s.count, 8);
  assert.equal(s.evidence.filter((e) => e.split === "검증").length, 2);
  assert.equal(s.id, study(entries.reverse(), scope).id);
  assert(s.passed.some((h) => h.key === "width"));
  assert.equal(shelf.study({ ...scope, kind: "standing" }).count, 0);
  assert.equal(shelf.study({ ...scope, category: "academy" }).count, 0);
  const dup = structuredClone(entries[0]!);
  dup.page = 2;
  dup.id = dup.id.slice(0, -1) + "2";
  const second = structuredClone(dup);
  second.sha = hash("new-file");
  second.id = "local-" + second.sha + "-1";
  const changed = study([...entries, dup, second], scope);
  assert.equal(changed.count, 8);
  assert.equal(changed.counts.duplicate, 2);
  for (const row of entries)
    if (s.evidence.find((e) => e.id === row.id)?.split === "검증") row.review!.title = [0.05, 0.1, 0.15, 0.2];
  const rejected = study(entries, scope).rules.find((r) => r.key === "width")!;
  assert(!rejected.pass);
  assert.equal(rejected.train, 6);
  assert.equal(rejected.check, 0);
  assert.equal(study(entries.slice(0, 4), scope).status, "insufficient");
  entries[0]!.observed.ratio = 10;
  assert.equal(study(entries, scope).counts.outside, 1);
});
test("이미지 분류는 사용자가 확인할 제안만 남기고 AI 규칙 검토에는 집계값만 보낸다", async (t) => {
  const { c, shelf } = await fixture(t);
  const e = c.entries()[0]!,
    tool = classifyTool(c, e.id);
  assert(!tool.text.includes(e.file));
  assert(tool.png!.length > 0);
  const proposal = tool.accept(JSON.stringify({ ...e.estimated, category: "shop", tags: [] })) as {
    proposed: { category: string };
  };
  assert.equal(proposal.proposed.category, "shop");
  assert.deepEqual(c.find(e.id).entry, e);
  assert.throws(() => tool.accept(JSON.stringify({ ...e.estimated, verified: true, allowLearning: true })));
  const plan = planTool(shelf, scope);
  for (const entry of c.entries())
    for (const needle of [entry.file, entry.id, entry.sha, "합성-", "미소치과"])
      assert(!plan.text.includes(needle));
  assert(!plan.png);
  assert.throws(() => plan.accept('{"summary":"강제 등록","tests":["shell"]}'));
  assert.throws(() => plan.accept('{"summary":"중복","tests":["width","width"]}'));
  const verdict = plan.accept('{"summary":"폭과 로고 검토","tests":["width","logo"]}') as {
    suggestions: string[];
    published: boolean;
  };
  assert.deepEqual(verdict.suggestions, ["width", "logo"]);
  assert.equal(verdict.published, false);
  assert(!shelf.active().length);
  c.revise(e.id, { ...e.review, allowLearning: false });
  assert.throws(() => plan.accept('{"summary":"변경","tests":["width"]}'));
});
test("명시적으로 승인된 스킬은 근거와 함께 보존되고 적용 시 제한된 수정과 재렌더링을 수행한다", async (t) => {
  const { c, shelf } = await fixture(t);
  const s = shelf.study(scope);
  assert(s.canPublish);
  assert(!shelf.active().length);
  assert.throws(() => shelf.publish({ scope, study: hash("old"), keys: ["width"] }));
  const stored = shelf.publish({ scope, study: s.id, keys: ["width", "height", "palette"] });
  const registered = shelf.load(stored.id);
  assert.equal(registered.rules.length, 3);
  assert.equal(shelf.active()[0]?.valid, true);
  const md = readFileSync(join(registered.dir, "SKILL.md"), "utf8");
  assert(md.includes("원본 8건"));
  assert(md.includes("[rules.json]"));
  assert(readFileSync(join(registered.dir, "rules.json"), "utf8").includes(s.evidence[0]!.digest));
  assert(!md.includes("미소치과") && !md.includes("합성-"));
  assert.throws(() => shelf.publish({ scope, study: s.id, keys: ["width", "height", "palette"] }));
  shelf.retire(stored.id);
  assert.throws(() => shelf.load(stored.id));
  assert.equal(shelf.publish({ scope, study: s.id, keys: ["width", "height", "palette"] }).id, stored.id);
  assert.equal(shelf.load(stored.id).record.created, registered.record.created);
  const org = { ...form, primary: "#311233", accent: "#803311" };
  const result = applyDesign(c, shelf, { form: org, colors: true, skill: stored.id });
  assert.equal(result.next.primary, b.primary);
  assert.equal(result.next.businessName, org.businessName);
  assert(result.cost < result.initialCost);
  assert(result.before !== result.after);
  assert(!result.productionApproved);
  assert.equal(applyDesign(c, shelf, { form: org, colors: false, skill: stored.id }).next.primary, org.primary);
  assert.throws(
    () => applyDesign(c, shelf, { form: { ...org, category: "hospital" }, colors: true, skill: stored.id }),
    /업종/
  );
  assert.throws(
    () => applyDesign(c, shelf, { form: { ...org, productionWidthMm: 5800 }, colors: true, skill: stored.id }),
    /규격/
  );
  const e = c.entries()[0]!;
  c.revise(e.id, { ...e.review, allowLearning: false });
  assert.throws(() => shelf.evidence({ scope: s.scope, study: s.id, key: "width", page: 0 }));
  assert(!shelf.active()[0]?.valid);
  assert.throws(() => shelf.load(stored.id), /근거/);
  assert.throws(() => applyDesign(c, shelf, { form, colors: true, skill: stored.id }));
  c.revise(e.id, e.review);
  appendFileSync(join(registered.dir, "SKILL.md"), "untrusted");
  assert.throws(() => shelf.load(stored.id));
  shelf.retire(stored.id);
  assert.equal(shelf.active().length, 0);
});
