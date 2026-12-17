import { test } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { parse } from "acorn";
import { unzipSync } from "fflate";
import { packageFixture } from "../src/kit.js";
import { example, parseKorean } from "../src/brief.js";
import { restore, verify, put } from "../src/checkpoint.js";
import { runProject } from "../src/project.js";

test("실제 MCP stdio + Mock 두 버전, 복원과 다시 검증, 덮어쓰기·변조 거부", async (t) => {
  const temp = mkdtempSync(join(tmpdir(), "간판 프로젝트-"));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const result = await runProject(parseKorean(example), "mock", temp);
  const { dir } = result,
    a = join(dir, "v001"),
    b = join(dir, "v002");
  assert.equal(result.selected, "v002");
  assert.equal(result.productionApproved, false);
  assert.equal(result.nativeVerified, false);
  assert.equal(result.referenceSource, "none");
  assert.equal(result.delta.outsideNameSlot, 0);
  assert.equal(verify(a).sha256, verify(b).parentSha256);
  assert(!readdirSync(dir, { recursive: true }).some((f) => String(f).toLowerCase().endsWith(".ai")));
  const load = (path: string) => JSON.parse(readFileSync(path, "utf8"));
  const m1 = load(join(a, "mock-mcp.json")),
    m2 = load(join(b, "mock-mcp.json"));
  assert.equal(m1.source, "mock");
  assert.equal(m1.execution.verification.foundObjects, 5);
  assert.equal(m2.execution.planId, m1.execution.planId);
  assert.equal(m2.execution.operations.updates, 1);
  assert.equal(m2.visualAssessment, "unavailable");
  assert.equal(load(join(b, "evaluation.json")).source, "local-fontkit");
  parse(readFileSync(join(dir, "run-signage.jsx"), "utf8"), { ecmaVersion: 3 });
  const guide = packageFixture(dir, temp);
  const zip = unzipSync(readFileSync(guide.zip));
  assert.equal(Object.keys(zip).length, guide.files);
  assert(guide.files >= 32);
  assert(!Object.keys(zip).some((name) => /\.ai$|mock-server|\.log$|\.env|\.\./.test(name)));
  for (const [name, data] of Object.entries(zip)) {
    if (/\.(otf|png)$/.test(name)) continue;
    assert(!Buffer.from(data).toString("utf8").includes(process.cwd()));
    assert(!Buffer.from(data).toString("utf8").includes(temp));
  }
  assert.deepEqual(Buffer.from(zip["signage-trial/v002/preview.png"]!), readFileSync(join(b, "preview.png")));
  assert.deepEqual(Buffer.from(zip["signage-trial/review.html"]!), readFileSync(join(dir, "review.html")));
  appendFileSync(join(dir, "run-signage.jsx"), "// changed");
  assert.throws(() => packageFixture(dir, temp), /다시 생성/);
  const original = verify(b).sha256;
  const copy = restore(b, temp);
  assert.notEqual(copy, b);
  assert.equal(verify(copy).sha256, original);
  assert.throws(() => put(copy, "preview.png", "overwrite"), /EEXIST/);
  assert.throws(() => put(dir, "../outside.json", "bad"));
  appendFileSync(join(copy, "plan.json"), " ");
  assert.throws(() => verify(copy), /해시/);
  assert.throws(() => restore(copy, temp));
  assert.equal(verify(b).sha256, original);
  const other = restore(a, temp);
  rmSync(join(other, "preview.png"));
  assert.throws(() => verify(other));
  if (process.platform !== "win32") {
    symlinkSync(join(a, "preview.png"), join(other, "preview.png"));
    assert.throws(() => verify(other), /읽을 수 없는/);
    symlinkSync(a, join(temp, "link"));
    assert.throws(() => restore(join(temp, "link"), temp));
  }
});
test("같은 요청을 동시에 실행해도 각 버전의 파일과 서버 이력이 독립적", async (t) => {
  const temp = mkdtempSync(join(tmpdir(), "sign-projects-"));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const b = parseKorean(example);
  const [a, c] = await Promise.all([
    runProject(b, "mock", temp),
    runProject({ ...b, phone: "02-0000-0000" }, "mock", temp),
  ]);
  assert.notEqual(a.dir, c.dir);
  assert.equal(verify(join(a.dir, "v001")).mode, "mock");
  assert.equal(verify(join(c.dir, "v002")).mode, "mock");
  assert.throws(() => packageFixture(c.dir, temp), /내장 시험 자료/);
  assert(!readFileSync(join(a.dir, "v001/plan.json"), "utf8").includes("02-0000-0000"));
  assert(readFileSync(join(c.dir, "v002/plan.json"), "utf8").includes("02-0000-0000"));
});
test("호출자가 잘못 지정한 모드는 Illustrator 경로로 넘어가지 않음", async () => {
  await assert.rejects(runProject(parseKorean(example), "real" as "illustrator"), /실행 모드/);
});
