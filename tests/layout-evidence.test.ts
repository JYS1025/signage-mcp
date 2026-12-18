import test from "node:test";
import assert from "node:assert/strict";
import { hash } from "../src/checkpoint.js";
import type { Entry } from "../src/catalog/catalog.js";
import { analyzePixels, type Metadata } from "../src/catalog/features.js";
import { study, studyWithCases, compareDemo, evidenceFor } from "../src/catalog/lab.js";
import { layoutEvidence } from "../src/catalog/layout-evidence.js";

const scope = { source: "local", category: "dental_clinic", kind: "wall" } as const;

// Deliberately ordered digests. With 16 cases, indices 0..3 are held out (two per layout).
function cases(count = 16, source: Entry["source"] = "local"): Entry[] {
  return Array.from({ length: count }, (_, i) => {
    const sha = i.toString(16).padStart(64, "0");
    const lower = i % 2 === 1;
    const estimated: Metadata = {
      category: scope.category,
      kind: scope.kind,
      logo: "left",
      mood: "calm",
      title: [0.25, lower ? 0.52 : 0.08, 0.6, 0.4],
      nameLength: 6,
      tags: [],
    };
    return {
      id: source + "-" + sha + "-1",
      page: 1,
      sha,
      source,
      file: i + ".png",
      format: "png",
      estimated,
      basis: [],
      review: { ...estimated, verified: true, allowLearning: source === "local" },
      observed: {
        previewHash: hash("preview" + i),
        width: 400,
        height: 100,
        unit: "px",
        ratio: 4,
        shape: "wide",
        colors: {
          background: lower ? "#000000" : "#FFFFFF",
          primary: lower ? "#FFFFFF" : "#000000",
          accent: null,
        },
        tone: lower ? "dark" : "light",
        tint: "neutral",
        contrast: 21,
        inkFraction: 0.25,
        validPalette: true,
        box: estimated.title,
        readablePdfText: false,
        grid: Array(64).fill(0),
      },
    };
  });
}

const inspect = (rows: Entry[]) => layoutEvidence(studyWithCases(rows, scope));

test("한 줄짜리 중간색은 보류하고 같은 색이 면을 이루면 보조색으로 읽는다", () => {
  const rgba = Buffer.alloc(400 * 100 * 4, 255);
  const band = (y: number, h: number, c: number) => {
    for (let i = y; i < y + h; i++) for (let x = 40; x < 360; x++) rgba.writeUInt32BE(c, (i * 400 + x) * 4);
  };
  const accent = () =>
    analyzePixels(400, 100, rgba, { width: 400, height: 100, unit: "px" }, "").observed.colors.accent;
  band(20, 24, 0x111111ff);
  band(44, 1, 0x777777ff);
  assert.equal(accent(), null);
  band(45, 2, 0x777777ff);
  assert.equal(accent(), "#777777");
});

test("v1의 소표본 민감도 · 좌우가 동전 던지기일 때도 후보가 되는 모든 배열을 센다", () => {
  for (const [size, expected] of [
    [5, 2],
    [6, 10],
    [8, 14],
    [10, 232],
  ] as const) {
    const rows = cases(size);
    let passed = 0;
    for (let mask = 0; mask < 2 ** size; mask++) {
      rows.forEach((row, i) => (row.review!.logo = mask & (1 << i) ? "left" : "right"));
      if (study(rows, scope).passed.some((r) => r.key === "logo")) passed++;
    }
    assert.equal(passed, expected);
  }
});

test("원본 판정과 해시를 유지하면서 실제 반례와 미확인을 나눠 보여 준다", () => {
  const rows = cases();
  rows[1]!.review!.logo = "unknown";
  rows[4]!.review!.logo = "right";
  const { result, train, hold } = studyWithCases(rows, scope);
  const rule = result.passed.find((r) => r.key === "logo")!;
  assert.deepEqual(rule.exceptions, [rows[4]!.sha, rows[1]!.sha]);
  assert.deepEqual(evidenceFor([...train, ...hold], rule), {
    matched: 14,
    different: [rows[4]!.sha],
    unknown: [rows[1]!.sha],
  });
});
test("상호 영역만으로 분석 대표를 고르고 배치별 검증을 해도 전체 규칙과 분할을 바꾸지 않는다", () => {
  const rows = cases();
  const before = study(rows, scope);
  const e = inspect(rows);
  assert(e?.groups);
  assert.deepEqual(
    e.groups.map((g) => g.representative),
    [rows[4]!.sha, rows[5]!.sha]
  );
  assert.deepEqual(
    e.comparisons.map((c) => [c.first.key, c.shared]),
    [
      ["logo", true],
      ["tone", false],
      ["tint", true],
    ]
  );
  assert(!before.passed.some((r) => r.key === "tone"));
  assert.deepEqual(e, inspect(rows.reverse()));
  assert.deepEqual(before, study(rows, scope));
  assert.equal(compareDemo(rows, studyWithCases(rows, scope)), null);
});

test("검증용 배경만 바꾸면 대표는 그대로 두고 재현되지 않은 차이를 숨긴다", () => {
  const rows = cases();
  const baseline = inspect(rows);
  rows[0]!.observed.tone = "dark";
  const changed = inspect(rows);
  assert.deepEqual(changed?.groups, baseline?.groups);
  assert(changed?.comparisons?.every((c) => c.first.key !== "tone"));
  rows[1]!.review!.logo = "unknown";
  assert(!inspect(rows)?.comparisons?.some((c) => c.first.key === "logo"));
});

test("색만 다른 한 배치, 경계 사례, 부족한 검증 묶음에 두 가지 스타일을 강제하지 않는다", () => {
  const flat = cases(40);
  for (const row of flat) row.review!.title = [0.25, 0.2, 0.6, 0.4];
  assert.match(inspect(flat)!.reason!, /뚜렷하게/);
  const ambiguous = cases();
  ambiguous[0]!.review!.title = [0.25, 0.3, 0.6, 0.4];
  assert.match(inspect(ambiguous)!.reason!, /따로 둔 그림/);
  const uneven = cases();
  uneven[0]!.review!.title = uneven[1]!.review!.title;
  assert.match(inspect(uneven)!.reason!, /따로 둔 그림/);
  assert.match(inspect(cases(12))!.reason!, /부족/);
  assert.equal(inspect(cases(4)), null);
  assert.equal(inspect(cases(41)), null);
});

test("다른 업종과 대조할 때 출처와 중복을 걸러내고 미확인을 불일치와 구별한다", () => {
  const rows = cases(13, "demo");
  const target = { ...scope, source: "demo" } as const;
  for (const row of rows.slice(5)) row.review!.category = "academy";
  rows[5]!.sha = rows[0]!.sha;
  rows[6]!.observed.previewHash = rows[1]!.observed.previewHash;
  rows[7]!.review!.kind = "channel";
  rows[8]!.review!.logo = "unknown";
  rows[9]!.review!.logo = "right";
  rows[10]!.review!.category = "shop";
  rows[10]!.observed.previewHash = rows[9]!.observed.previewHash;
  rows[11]!.review = null;
  rows.push(...cases().map((row) => ({ ...row, review: { ...row.review!, category: "shop" as const } })));
  const group = studyWithCases(rows, target);
  const control = compareDemo(rows, group);
  assert.equal(layoutEvidence(group), null);
  assert.equal(control?.total, 3);
  assert.deepEqual(
    control.matches.find((p) => p.key === "logo"),
    { key: "logo", matched: 1, unknown: 1 }
  );
  assert(!JSON.stringify(control).match(/\.png|[a-f0-9]{64}/));
  assert.equal(compareDemo(rows.slice(0, 5), group), null);
});
