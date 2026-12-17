import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  mkdtempSync,
  rmSync,
  readFileSync,
  writeFileSync,
  appendFileSync,
  mkdirSync,
  readdirSync,
  symlinkSync,
} from "node:fs";
import { PNG } from "pngjs";
import { unzipSync } from "fflate";
import { Workspace, quick, exportNew } from "../src/desktop/workspace.js";
import { asBrief, fieldValues } from "../src/desktop/agent.js";
import { example, parseKorean, BriefSchema } from "../src/brief.js";
import { initialPlan, symbolGroup } from "../src/design.js";
import { hash, verify } from "../src/checkpoint.js";

const form = fieldValues(parseKorean(example));
function setup(t: TestContext) {
  const parent = mkdtempSync(join(tmpdir(), "signage-studio-"));
  const root = join(parent, "Projects");
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  return { parent, root, ws: new Workspace(root, process.cwd()) };
}
const picture = (url: string) => Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
test("네 업종의 편집기 미리보기와 별도 프로세스의 체크포인트가 모두 일치한다", async (t) => {
  const { root, ws } = setup(t);
  const titles = {
    academy: "새봄영어학원",
    dental_clinic: "서울바른치과",
    hospital: "가나다정형외과",
    shop: "마음카페",
  };
  const paths = new Set();
  const sample = ws.load("sample");
  assert.equal(sample.form.businessName, form.businessName);
  assert.equal(ws.history().length, 0);
  for (const category of BriefSchema.shape.category.options) {
    const input = {
      ...form,
      category,
      businessName: titles[category],
      logoPercent: 85,
      namePercent: 93,
      tracking: category === "academy" ? 34 : null,
      phone: category === "hospital" ? "02-0000-0000" : "",
    };
    const b = asBrief(input);
    paths.add(symbolGroup(b));
    const draft = initialPlan(b);
    assert(JSON.stringify(draft).includes(b.businessName));
    const preview = quick(input);
    const run = ws.generate(input);
    await assert.rejects(ws.generate(input), /이전 시안/);
    const final = await run;
    assert.deepEqual(final.form, input);
    assert.equal(ws.busy, false);
    assert.equal(final.v001.image, preview.v001.image);
    assert.equal(final.v002.image, preview.v002.image);
    assert.notEqual(final.v001.image, final.v002.image);
    assert.deepEqual(ws.picture(final.id, "v002").png, picture(preview.v002.image));
    assert.equal(PNG.sync.read(ws.save(final.id, "v001", "png")).width, 2400);
    assert.equal(verify(join(root, final.id, "v001")).sha256, verify(join(root, final.id, "v002")).parentSha256);
    assert(!readdirSync(ws.folder(final.id), { recursive: true }).some((path) => /\.ai$/i.test(String(path))));
    assert.throws(() => ws.save("sample", "v002", "png"));
    assert.deepEqual(ws.load(final.id), final);
  }
  assert.equal(paths.size, 4);
  assert.equal(new Workspace(root, process.cwd()).history().length, 4);
});
test("초안·수정안 내보내기를 제한하고 수정되거나 미완성인 작업은 새로 열지 않는다", async (t) => {
  const { root, ws, parent } = setup(t);
  const result = await ws.generate({ ...form, phone: "02-0000-0000" });
  const dir = join(root, result.id);
  const secret = "DO_NOT_EXPORT_FOREIGN_BYTES";
  writeFileSync(join(dir, "notes.txt"), secret);
  const archive = unzipSync(ws.save(result.id, "v002", "zip"));
  assert(Object.values(archive).every((b) => !Buffer.from(b).includes(secret)));
  assert(Object.keys(archive).every((s) => !s.includes("..") && !s.startsWith("/") && !s.endsWith(".ai")));
  const guide = Buffer.from(archive["signage-trial/START-KO.txt"]!).toString();
  assert(guide.includes(form.businessName) && guide.includes("검증 전"));
  const filename = join(parent, "야외.PNG");
  const chosen = ws.save(result.id, "v002", "png");
  exportNew(filename, "png", chosen);
  assert.throws(() => exportNew(filename, "png", Buffer.from("other")), /같은 이름/);
  assert.equal(hash(readFileSync(filename)), hash(chosen));
  assert.throws(() => exportNew(join(parent, "bad.ai"), "png", chosen));
  const link = join(parent, "별칭.png");
  symlinkSync(filename, link);
  assert.throws(() => exportNew(link, "png", Buffer.from("other")));
  assert.equal(hash(readFileSync(filename)), hash(chosen));
  assert.throws(() => ws.load("../"));
  appendFileSync(join(dir, "run-signage.jsx"), "alert('NO');");
  assert.throws(() => ws.save(result.id, "v002", "zip"));
  appendFileSync(join(dir, "v002/preview-1200.png"), "tamper");
  assert.throws(() => ws.load(result.id));
  writeFileSync(join(dir, "incomplete.json"), "{}");
  mkdirSync(join(root, "mock-20260221123456-aaaaaa"));
  assert.deepEqual(ws.history(), []);
});
test("간판의 규격·문구·색상 입력 오류와 허용되지 않은 임의 속성을 실행 전 거부한다", () => {
  for (const delta of [
    { phone: "000" },
    { businessName: "" },
    { businessName: "<jsx>" },
    { productionWidthMm: -1 },
    { productionHeightMm: 120 },
    { logoPercent: 120 },
    { tracking: 400 },
    { jsx: "no" },
    { primary: "#FFFFFF" },
  ]) {
    assert.throws(() => asBrief({ ...form, ...delta }));
  }
  assert.equal(quick({ ...form, productionWidthMm: 10000, productionHeightMm: 1500 }).scale, 10);
});
test("수락한 제안 중 저장 시 남은 항목만 근거로 기록하고 이전 작업과 대조한다", async (t) => {
  const { ws, root } = setup(t);
  const first = await ws.generate(form);
  assert.equal(first.lineage?.parent, null);
  const next = { ...form, namePercent: 95, tracking: 28 };
  const suggestion = ws.lineage.offer(
    { kind: "ai", service: "gemini", model: "gemini-test" },
    { changed: ["namePercent", "tracking"], next, summary: "저장하면 안 되는 응답" }
  ) as { offer: string };
  assert.throws(() => ws.lineage.accept("unknown"));
  assert.deepEqual(ws.lineage.accept(suggestion.offer), next);
  assert.throws(() => ws.lineage.accept(suggestion.offer));
  const second = await ws.generate({ ...next, tracking: 52 });
  assert.deepEqual(second.lineage?.used, [
    { source: { kind: "ai", service: "gemini", model: "gemini-test" }, fields: ["namePercent"] },
  ]);
  assert.equal(second.lineage?.parent?.id, first.id);
  const path = join(root, second.id, "studio.json");
  const data = readFileSync(path, "utf8");
  assert(!data.includes("저장하면") && !data.includes(form.businessName));
  const result = ws.compare(second.id);
  assert.deepEqual(result.form, first.form);
  assert.equal(result.before, first.v002.image);
  assert.equal(result.after, second.v002.image);
  const zip = unzipSync(ws.save(second.id, "v002", "zip"));
  assert(!Object.keys(zip).some((s) => s.includes("studio.json")));
  writeFileSync(path, data.replace("gemini-test", "other"));
  assert.throws(() => ws.load(second.id));
  appendFileSync(join(root, first.id, "v002/preview.png"), "tamper");
  assert.throws(() => ws.compare(second.id));
});
