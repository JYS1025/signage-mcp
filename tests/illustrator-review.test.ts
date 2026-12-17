import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PNG } from "pngjs";
import { hash } from "../src/checkpoint.js";
import { training } from "../src/illustrator/training.js";
import { recent, proof } from "../src/illustrator/history.js";
import { contactSheet, visualTool } from "../src/desktop/visual.js";

const stamp = "20261215001429-sample";
const id = "session-" + stamp;
const a = training().image,
  b = training([{ key: "B", scale: 105 }]).image;
function fixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "signage-review-"));
  const session = join(dir, id);
  mkdirSync(session);
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  const save = (file: string, bytes: Buffer | string) => writeFileSync(join(session, file), bytes);
  const receipt = {
    operation: "copy",
    file: "edit-" + stamp + ".ai",
    version: "테스트용",
    sha256: hash("absent"),
    sourceSha256: hash("source"),
    changes: [{ key: "B", scale: 105 }],
    created: Date.now(),
    approvedForProduction: false,
    before: hash(a),
    after: hash(b),
  };
  save("receipt.json", JSON.stringify(receipt));
  save("before.png", a);
  save("after.png", b);
  return { dir, session, save, receipt };
}
test("기록 조회는 저장해 둔 두 합성 PNG만 비교하고 네이티브 파일이 없으면 일치로 표시하지 않는다", async (t) => {
  const { dir, session } = fixture(t);
  assert.equal(recent(join(dir, "empty")).items.length, 0);
  const list = recent(dir);
  assert.equal(list.items.length, 1);
  assert.equal(list.pending, 0);
  const result = await proof(dir, id);
  assert.equal(result.current, false);
  assert.equal(result.original, false);
  assert.equal(result.operation, "copy");
  assert(result.pixels !== null && result.pixels > 0 && result.pixels < 60);
  assert.deepEqual(result.before, a);
  assert.deepEqual(result.after, b);
  assert.deepEqual(readdirSync(session).sort(), ["after.png", "before.png", "receipt.json"]);
});
test("누락한 기록, 다른 작업 파일명, 경로 이탈, PNG 교체와 제작 승인 변경을 거부한다", async (t) => {
  const { dir, save, receipt } = fixture(t);
  mkdirSync(join(dir, id.replace("sample", "absent")));
  assert.equal(recent(dir).pending, 1);
  await assert.rejects(proof(dir, "../" + id));
  save("after.png", a);
  await assert.rejects(proof(dir, id));
  save("after.png", b);
  for (const replacement of [
    { file: "edit-20261215001429-otherZ.ai" },
    { file: "../escape.ai" },
    { approvedForProduction: true },
    { sourceSha256: "" },
    { changes: [{ key: "A", code: "none" }] },
  ]) {
    save("receipt.json", JSON.stringify({ ...receipt, ...replacement }));
    assert.equal(recent(dir).items.length, 0);
    await assert.rejects(proof(dir, id));
  }
});
test("기록 폴더 바로가기를 따라가지 않는다", { skip: process.platform === "win32" }, async (t) => {
  const { dir, session } = fixture(t);
  const alias = id.replace("sample", "linked");
  symlinkSync(session, join(dir, alias));
  assert.equal(recent(dir).items.length, 1);
  await assert.rejects(proof(dir, alias));
});
test("시각 검토는 1MB 이하의 동의용 합성 이미지만 준비하고 점수, 과도한 문구, 코드, 변경 명령을 거부한다", async () => {
  const tool = await visualTool(b, a);
  assert(tool.png && tool.png.length <= 1024 * 1024);
  assert.doesNotMatch(tool.text + tool.request, /서울바른치과|02-0000-0000|session-|\.ai/);
  const png = PNG.sync.read(tool.png);
  assert.equal(png.width, 1224);
  assert.equal(png.height, 2 * (270 + 36 + 32) + 12);
  assert.deepEqual(await contactSheet(b, a), tool.png);
  const accepted = { choice: "after", findings: [{ topic: "margin", note: "글자와 기호 간격을 확인하세요." }] };
  assert.deepEqual(tool.accept(JSON.stringify(accepted)), {
    choice: "after",
    findings: [{ topic: "여백과 정렬", note: accepted.findings[0]!.note }],
  });
  for (const v of [
    { score: 100 },
    { jsx: "file" },
    { choice: "submit" },
    { findings: [] },
    { findings: [...accepted.findings, ...accepted.findings] },
    { findings: [{ topic: "margin", note: "<script />" }] },
    { edits: [] },
  ])
    assert.throws(() => tool.accept(JSON.stringify({ ...accepted, ...v })));
  const one = await visualTool(b);
  assert.throws(() => one.accept(JSON.stringify(accepted)));
  assert(one.accept(JSON.stringify({ ...accepted, choice: "unclear" })));
  await assert.rejects(contactSheet(a, tool.png));
});
