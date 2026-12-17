import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { example, parseKorean } from "../src/brief.js";
import { initialPlan, reviseName } from "../src/design.js";
import { shape } from "../src/font.js";
import { compileScript, nativeJob, validateReceipt, verifyEnvelope } from "../src/native.js";
import { proofOps } from "../src/library.js";
import { inspectContent } from "../src/quality.js";
import { pathBox } from "../src/render.js";

const b = parseKorean(example),
  p = initialPlan(b),
  q = reviseName(p, b, 1).plan;
const jobs = [nativeJob(b, p, "v001"), nativeJob(b, q, "v002")];
const source = compileScript(jobs, { base: "/proof", resultPath: "/proof/report.json" });
const simulator = readFileSync("tests/illustrator-dom.js", "utf8");
function simulate(flags: Record<string, boolean>, script = source) {
  const report = runInNewContext(
    simulator +
      "\n" +
      script +
      `
JSON.stringify({raw:[...files].find(([path])=>path.endsWith(".json"))?.[1],paths:[...files.keys()],saves,closed,exportsLog,alerts,
count:app.documents.length,active:app.activeDocument?.name,coordinates:app.coordinateSystem,level:app.userInteractionLevel})
`,
    { flags, measure: shape, curveBox: pathBox },
    { timeout: 5000 }
  );
  return JSON.parse(report) as {
    raw: string;
    paths: string[];
    saves: string[];
    closed: string[];
    exportsLog: string[];
    alerts: string[];
    count: number;
    active?: string;
    coordinates: string;
    level: string;
  };
}
test("Mock DOM · 실제 라이브러리와 JSX 전체 경로, 부분 수정, 복사본 아웃라인", () => {
  const r = simulate({});
  const result = verifyEnvelope(r.raw);
  assert.equal(result.versions.length, 2);
  assert.deepEqual(result.versions[0]!.ids, result.versions[1]!.ids);
  assert.deepEqual(inspectContent(b, p, result.versions[0]!.inspection), []);
  assert.deepEqual(inspectContent(b, q, result.versions[1]!.inspection), []);
  assert.equal(result.versions[1]!.outline?.converted, 1);
  assert.deepEqual(r.saves, [
    "/proof/v001/editable.ai",
    "/proof/v002/editable.ai",
    "/proof/v002/outline-review.ai",
  ]);
  assert.equal(r.exportsLog.length, 8);
  assert.equal(r.count, 0);
  assert.equal(r.coordinates, "original");
  assert.equal(r.level, "normal");
  assert(!r.paths.some((p) => p.endsWith("source.ai")));
});
test("Mock DOM · 독립 실행형 JSX와 새 출력 폴더", () => {
  const r = simulate({}, compileScript(jobs, { portable: true }));
  assert.equal(verifyEnvelope(r.raw).versions[1]?.reopened, true);
  assert.match(r.alerts[0]!, /재열기 검사를 마쳤습니다/);
});
test("배포하는 JSX는 허용한 7개 작업과 고정된 시안 명령만 등록", () => {
  const code = compileScript(jobs, { portable: true });
  assert.deepEqual(
    [...code.matchAll(/MCP\.ops\.(\w+)\s*=\s*function/g)].map((m) => m[1]).sort(),
    [...proofOps, "signage_proof"].sort()
  );
  assert(
    !/save_all_documents|close_all_documents|print_document|run_action|app\.quit\(|\.executeMenuCommand\(|eval\s*\(/.test(
      code
    )
  );
  assert(!code.includes(process.cwd()));
});
test("버전별 UUID·파일 목록·피검사 객체·저장 후 크기 변조와 잘린 보고서 차단", () => {
  const sim = simulate({});
  const raw = verifyEnvelope("\ufeff" + sim.raw);
  const first = raw.versions[0]!,
    second = raw.versions[1]!;
  const prev = { job: jobs[0]!, ids: first.ids };
  validateReceipt(first, jobs[0]!);
  validateReceipt(second, jobs[1]!, prev);
  for (const change of [
    (r: typeof second) => (r.ids.dental_symbol = "wrong"),
    (r: typeof second) => (r.png[0]!.width = 400),
    (r: typeof second) => (r.before.truncated = true),
    (r: typeof second) => (r.outline!.converted = 9),
    (r: typeof second) => r.before.items.find((i) => i.name === "business_name")!.fontSize!++,
    (r: typeof second) => (r.inspection.items[0]!.uuid = "lost"),
    (r: typeof second) => (r.inspection.source = "local-fontkit"),
  ]) {
    const row = structuredClone(second);
    change(row);
    assert.throws(() => validateReceipt(row, jobs[1]!, prev));
  }
  assert.throws(() => verifyEnvelope(sim.raw.slice(0, -10)));
  assert.throws(() => verifyEnvelope(sim.raw.replace('"truncated":false,"issues"', '"truncated":true,"issues"')));
});
test("Mock DOM · 상호 외 전화번호를 수정하지 않고 두 텍스트의 아웃라인을 별도 검사", () => {
  const b2 = { ...b, phone: "02-0000-0000" };
  const start = initialPlan(b2),
    next = reviseName(start, b2, 1).plan;
  const r = simulate(
    {},
    compileScript([nativeJob(b2, start, "v001"), nativeJob(b2, next, "v002")], { portable: true })
  );
  const res = verifyEnvelope(r.raw).versions;
  assert.equal(res[1]!.outline?.converted, 2);
  assert.deepEqual(
    res[0]!.inspection.items.find((i) => i.name === "phone"),
    res[1]!.inspection.items.find((i) => i.name === "phone")
  );
});
test("Mock DOM · 1% 실측 보정 허용, 다른 크기의 글꼴 차단", () => {
  const res = verifyEnvelope(simulate({ smallDrift: true }).raw).versions;
  const frame = res[0]!.inspection.items.find((i) => i.name === "business_name")!;
  const planned = p.elements.find((e) => e.name === "business_name")!;
  assert("fontSize" in planned && frame.fontSize! < Number(planned.fontSize) - 0.15);
  assert.deepEqual(inspectContent(b, p, res[0]!.inspection), []);
  const rejected = simulate({ largeDrift: true });
  assert.throws(() => verifyEnvelope(rejected.raw));
  assert.equal(rejected.saves.length, 0);
});
test("Mock DOM · 기존 문서는 닫거나 저장하지 않음", () => {
  for (const script of [source, compileScript(jobs, { portable: true })]) {
    const r = simulate({ open: true }, script);
    assert.equal(r.count, 1);
    assert.equal(r.active, "고객 작업");
    assert.equal(r.saves.length + r.closed.length + r.exportsLog.length, 0);
    assert.equal(r.level, "normal");
    assert.equal(r.coordinates, "original");
  }
});
for (const key of [
  "noFont",
  "substitute",
  "pathFailure",
  "badOutline",
  "existing",
  "lostId",
  "duplicate",
  "badText",
  "missingFile",
]) {
  test("Mock DOM · 실패 중단 · " + key, () => {
    const r = simulate({ [key]: true });
    assert.throws(() => verifyEnvelope(r.raw));
    assert.equal(r.saves.length, ["lostId", "duplicate", "badText", "missingFile"].includes(key) ? 1 : 0, r.raw);
    assert.equal(r.exportsLog.length, 0);
    assert.equal(r.coordinates, "original");
    assert.equal(r.level, "normal");
  });
}
