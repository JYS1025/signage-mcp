import { existsSync, mkdirSync, renameSync, mkdtempSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { hash, put, readLocal, safeDir } from "../checkpoint.js";
import { DeskError } from "../errors.js";
import { type Catalog, type Entry, dataURL } from "./catalog.js";
import { kind, labels, mood, sector, source, digest, round, sameExport, type Review } from "./features.js";
import { distribution } from "../skills.js";

export const focus = z.object({ source, category: sector, kind: kind.optional(), mood: mood.optional() }).strict();
export type Focus = z.infer<typeof focus>;
export const metricNames = {
  width: "상호 너비",
  height: "상호 높이",
  middle: "상호 세로 중심",
  margin: "좌우 바깥 여백",
  density: "전경 비율",
  logo: "로고 위치",
  tone: "배경 밝기",
  tint: "주요 색상 계열",
  palette: "반복 색상 조합",
  mood: "분위기",
  font: "상호 글꼴",
  typeRatio: "상호 글자 크기 비율",
  tracking: "상호 자간",
} as const;
export const imageMetric = z.enum([
  "width",
  "height",
  "middle",
  "margin",
  "density",
  "logo",
  "tone",
  "tint",
  "palette",
  "mood",
]);
export const typeMetrics = ["font", "typeRatio", "tracking"] as const;
export const metric = z.enum([...imageMetric.options, ...typeMetrics]);
export type Metric = z.infer<typeof metric>;
export const minimum = 5;
const tolerance: Partial<Record<Metric, number>> = {
  width: 0.095,
  height: 0.075,
  middle: 0.06,
  margin: 0.06,
  density: 0.075,
  typeRatio: 0.06,
  tracking: 15,
};
const percentage = (n: number) => Math.round(n * 1000) / 10 + "%";
const stableHash = (data: unknown) => hash(JSON.stringify(data));
const scopeLabel = (s: Focus) =>
  [labels.category[s.category], s.kind && labels.kind[s.kind], s.mood && labels.mood[s.mood]]
    .filter(Boolean)
    .join(" · ");

export type Sample = { item: Entry; confirmed: Review };
export type Observation = { item: Pick<Entry, "observed">; confirmed: Pick<Review, "title" | "mood" | "logo"> };
function value(s: Observation, key: Metric): string | number | null {
  const r = s.confirmed,
    o = s.item.observed,
    b = r.title!;
  switch (key) {
    case "width":
      return round(b[2]);
    case "height":
      return round(b[3]);
    case "middle":
      return round(b[1] + b[3] / 2);
    case "margin":
      return o.box ? round((1 - o.box[2]) / 2) : null;
    case "density":
      return o.inkFraction;
    case "logo":
      return r.logo === "unknown" ? null : r.logo;
    case "tone":
      return o.validPalette ? o.tone : null;
    case "tint":
      return o.validPalette ? o.tint : null;
    case "palette":
      return o.validPalette && o.colors.accent
        ? [o.colors.background, o.colors.primary, o.colors.accent].join(" ")
        : null;
    case "mood":
      return r.mood === "unknown" ? null : r.mood;
    case "font":
    case "typeRatio":
    case "tracking":
      return o.titleStyle?.[key] ?? null;
  }
}
function human(key: Metric, v: string | number) {
  if (typeof v === "number") return key === "tracking" ? String(v) : percentage(v);
  const map =
    key === "logo"
      ? labels.logo
      : key === "tone"
        ? labels.tone
        : key === "tint"
          ? labels.tint
          : key === "mood"
            ? labels.mood
            : null;
  return (map as Record<string, string> | null)?.[v] ?? v;
}

type Rule = {
  key: Metric;
  title: string;
  target: string | number;
  display: string;
  band: number | null;
  train: number;
  trainTotal: number;
  check: number;
  checkTotal: number;
  support: string[];
  exceptions: string[];
  pass: boolean;
  reason: string;
};
// A missing observation is neither a match nor a measured difference.
function match(s: Observation, { key, target, band }: Pick<Rule, "key" | "target" | "band">) {
  const v = value(s, key);
  if (v === null) return null;
  return typeof v === "number" && typeof target === "number" ? Math.abs(v - target) <= band! + 1e-6 : v === target;
}
export function checkMetric(s: Observation, r: Pick<Rule, "key" | "target" | "band" | "display">) {
  const actual = value(s, r.key),
    ok = match(s, r);
  const text = actual === null ? "미확인" : human(r.key, actual);
  return {
    key: r.key,
    ok,
    text,
    line:
      metricNames[r.key] +
      "    기준 " +
      r.display +
      "    현재 " +
      text +
      "    " +
      (ok === null ? "판정 보류" : ok ? "범위 안" : "범위 밖"),
  };
}
export function repeated(matches: number, total: number, checked: number, held: number) {
  return matches >= 3 && matches / total >= 0.7 && checked >= 2 && checked / held >= 0.66;
}
export function testHypothesis(key: Metric, train: Sample[], hold: Sample[]): Rule {
  const vals = train.map((s) => value(s, key)).filter((v) => v !== null);
  const band = tolerance[key] ?? null;
  let target: string | number = "자료 없음";
  if (vals.length) {
    if (band !== null) target = round(distribution(vals as number[]).median);
    else {
      const counts = new Map<string, number>();
      for (const item of vals as string[]) counts.set(item, (counts.get(item) ?? 0) + 1);
      target = [...counts].sort(([a, x], [b, y]) => y - x || a.localeCompare(b))[0]![0];
    }
  }
  const agrees = (s: Sample) => match(s, { key, target, band }) === true;
  const trainCount = train.filter(agrees).length,
    checkCount = hold.filter(agrees).length;
  const all = [...train, ...hold];
  const pass = repeated(trainCount, train.length, checkCount, hold.length);
  const reason = pass
    ? "분리한 사례에서도 반복됨"
    : vals.length < 3
      ? "확인된 특성 부족"
      : trainCount < 3 || trainCount / train.length < 0.7
        ? "사례별 차이가 큼"
        : "별도 검증 사례에서 반복되지 않음";
  const display =
    human(key, target) +
    (typeof target === "number" && band
      ? key === "tracking"
        ? " ± " + band + " (1/1000 em)"
        : " ± " + Math.round(band * 1000) / 10 + "%p"
      : "");
  return {
    key,
    title: metricNames[key],
    target,
    display,
    band,
    train: trainCount,
    trainTotal: train.length,
    check: checkCount,
    checkTotal: hold.length,
    support: all.filter(agrees).map((s) => s.item.sha),
    exceptions: all.filter((s) => !agrees(s)).map((s) => s.item.sha),
    pass,
    reason,
  };
}

function collect(entries: Entry[], scope: Focus, exclude: Sample[] = []) {
  const demo = scope.source === "demo";
  const seen = new Set(exclude.map((s) => s.item.sha));
  const examples = entries.filter((e) => e.source === "demo");
  const candidates: Sample[] = [];
  const counts = { category: 0, unconfirmed: 0, otherScope: 0, outside: 0, duplicate: 0, example: 0 };
  const rows = [...entries].filter((e) => e.source === scope.source).sort((a, b) => a.id.localeCompare(b.id));
  for (const item of rows) {
    const r = item.review;
    if ((r ?? item.estimated).category !== scope.category) continue;
    counts.category++;
    if (!r || !r.title || !r.verified || (!demo && !r.allowLearning)) {
      counts.unconfirmed++;
      continue;
    }
    if ((scope.kind && r.kind !== scope.kind) || (scope.mood && r.mood !== scope.mood)) {
      counts.otherScope++;
      continue;
    }
    if (item.observed.ratio < 2.8 || item.observed.ratio > 7) {
      counts.outside++;
      continue;
    }
    if (!demo && examples.some((e) => sameExport(e.observed, item.observed))) {
      counts.example++;
      continue;
    }
    const duplicate = (c: Sample) => sameExport(c.item.observed, item.observed);
    if (seen.has(item.sha) || candidates.some(duplicate) || exclude.some(duplicate)) {
      counts.duplicate++;
      continue;
    }
    seen.add(item.sha);
    candidates.push({ item, confirmed: r });
  }
  return { counts, candidates };
}

// Keep source files and review metadata out of Study, persisted v1 rules and MCP results.
export function study(entries: Entry[], input: Focus) {
  return studyWithCases(entries, input).result;
}

// Fixed measurement tools, finite decisions, one deterministic split per corpus.
// Hypotheses are fitted only on train. Validation cases are never retried as training cases.
export function studyWithCases(entries: Entry[], input: Focus) {
  const scope = focus.parse(input);
  const demo = scope.source === "demo";
  const trace: Array<{ stage: string; note: string }> = [];
  const record = (stage: string, note: string) => trace.push({ stage, note });
  const { counts, candidates } = collect(entries, scope);
  record(
    "범위 설정",
    scopeLabel(scope) + " · " + (demo ? "연습 자료" : "사용을 승인한 작업") + " · 가로세로비 2.8~7"
  );
  record(
    "근거 확인",
    `업종 사례 ${counts.category}건 중 사용 가능 ${candidates.length}건. 미확인·사용 제외 ${counts.unconfirmed}건, 중복 ${counts.duplicate}건, 다른 조건 ${counts.otherScope}건, 규격 제외 ${counts.outside}건, 연습 중복 ${counts.example}건.`
  );
  const dataset = stableHash(candidates.map((s) => [s.item.id, s.item.observed, s.confirmed]));
  const available = candidates.length >= minimum;
  const checkSize = available ? Math.max(2, Math.ceil(candidates.length * 0.25)) : 0;
  // Source-file content digests also determine the split, so page order and filenames cannot tune it.
  const train = candidates.slice(checkSize),
    hold = candidates.slice(0, checkSize);
  const rules: Rule[] = [];
  if (available) {
    record(
      "나누기",
      `서로 다른 원본 ${train.length}건으로 가설을 만들고 ${hold.length}건은 검증용으로 남겼습니다.`
    );
    // Preserve the exact v1 output for image-only studies. Never infer type from outlines.
    const tools: Metric[] = imageMetric.options.filter((key) => !(key === "mood" && scope.mood));
    for (const key of typeMetrics) if (train.some((sample) => value(sample, key) !== null)) tools.push(key);
    record(
      "가설 만들기",
      `확인된 상호 영역과 ${tools.some((k) => k === "typeRatio") ? "글자 속성, " : ""}픽셀 특성으로 ${tools.length}개 항목의 중앙값 또는 최빈값을 구했습니다.`
    );
    for (const key of tools) rules.push(testHypothesis(key, train, hold));
    record(
      "반례 검사",
      `별도 사례에서 검증한 뒤 반복성이 부족한 ${rules.filter((r) => !r.pass).length}개 항목을 제외했습니다.`
    );
  } else {
    record(
      "보류",
      `중복되지 않는 확인 자료가 ${minimum - candidates.length}건 더 필요합니다. 기준을 완화하지 않습니다.`
    );
  }
  const passed = rules.filter((r) => r.pass);
  const status = demo ? "simulation" : !available ? "insufficient" : passed.length ? "review" : "inconsistent";
  if (available)
    record(
      "판정",
      demo
        ? "연습 결과는 실제 스킬로 등록할 수 없습니다."
        : passed.length
          ? "반복된 항목 중 사용할 규칙을 선택해 주세요."
          : "일관된 규칙을 찾지 못했습니다. 사례의 업종과 용도를 점검해 주세요."
    );
  const ratios = candidates.map((s) => s.item.observed.ratio);
  const ratio = ratios.length ? distribution(ratios) : null;
  const evidence = candidates.map((s, i) => ({
    id: s.item.id,
    digest: s.item.sha,
    split: available ? (i < checkSize ? "검증" : "분석") : "보류",
  }));
  const id = stableHash({ version: 1, scope, dataset, rules, status });
  const result = {
    id,
    scope,
    label: scopeLabel(scope),
    dataset,
    ratio,
    trace,
    counts,
    minimum,
    count: candidates.length,
    evidence,
    status,
    rules,
    passed,
    canPublish: status === "review",
  };
  return { result, train, hold };
}
export type Study = ReturnType<typeof study>;

// Preserve v1's single exception list on disk, but distinguish missing measurements at review time.
export function evidenceFor(samples: Sample[], rule: Rule) {
  const different: string[] = [],
    unknown: string[] = [];
  for (const sample of samples) {
    const test = match(sample, rule);
    if (test === null) unknown.push(sample.item.sha);
    else if (!test) different.push(sample.item.sha);
  }
  return { matched: samples.length - different.length - unknown.length, different, unknown };
}

// Descriptive control only. Fit once, then use those exact targets and bands in the other sectors.
export function compareDemo(entries: Entry[], { result, train, hold }: ReturnType<typeof studyWithCases>) {
  const { scope, passed } = result;
  if (scope.source !== "demo" || !passed.length) return null;
  const peers: Sample[] = [];
  for (const category of sector.options) {
    if (category === scope.category) continue;
    peers.push(...collect(entries, { ...scope, category }, [...train, ...hold, ...peers]).candidates);
  }
  if (!peers.length) return null;
  return {
    scope: "다른 업종의 합성 예제에 지정한 종류와 분위기 조건을 똑같이 적용했습니다.",
    total: peers.length,
    matches: passed.map((rule) => {
      const { matched, unknown } = evidenceFor(peers, rule);
      return { key: rule.key, matched, unknown: unknown.length };
    }),
    note: "다른 업종에서도 반복되는지 보는 참고 수치입니다. 업종 고유의 특징이나 취향으로 단정하지 마세요.",
  };
}
// Exploratory subgroup search. Never optimize thresholds and never publish from discovery.
export function discover(entries: Entry[], origin: Focus["source"]) {
  const mode = source.parse(origin);
  const suggestions = [];
  const steps: string[] = [];
  function describe(s: Study, why: string) {
    return {
      scope: s.scope,
      label: s.label,
      id: s.id,
      count: s.count,
      missing: Math.max(0, s.minimum - s.count),
      passed: s.passed.map((r) => r.title),
      why,
      status: s.status,
    };
  }
  for (const category of sector.options) {
    const base = study(entries, { source: mode, category });
    if (!base.count && !base.counts.category) continue;
    suggestions.push(
      describe(
        base,
        base.count < minimum ? "검토한 원본이 더 필요합니다." : "업종 전체에서 반복되는 특성을 확인합니다."
      )
    );
    steps.push(base.label + " · 근거 " + base.count + "건, 반복 " + base.passed.length + "개");
    if (base.count <= minimum) continue;
    const branches = new Set<string>();
    // Only consider sufficiently represented known labels. No names or custom tags leave this process.
    for (const key of ["kind", "mood"] as const) {
      const groups = new Map<string, number>();
      for (const e of entries) {
        const m = e.review;
        if (
          e.source !== mode ||
          !m ||
          m.category !== category ||
          m[key] === "unknown" ||
          (!m.allowLearning && mode === "local")
        )
          continue;
        groups.set(m[key], (groups.get(m[key]) ?? 0) + 1);
      }
      for (const [v, n] of [...groups.entries()].sort()) {
        if (n < minimum) continue;
        const branch = study(entries, focus.parse({ ...base.scope, [key]: v }));
        if (branch.count < minimum || branch.count >= base.count || branches.has(branch.dataset)) continue;
        const distinct = branch.passed.filter((t) => {
          const prior = base.passed.find((p) => p.key === t.key);
          if (!prior) return true;
          return typeof prior.target === "number" && typeof t.target === "number"
            ? Math.abs(prior.target - t.target) > (prior.band ?? 0)
            : prior.target !== t.target;
        });
        if (!distinct.length) continue;
        branches.add(branch.dataset);
        suggestions.push(describe(branch, "업종 전체와 다른 경향 · " + distinct.map((r) => r.title).join(", ")));
        steps.push(branch.label + " · " + branch.count + "건을 별도 확인");
      }
    }
  }
  return { origin: mode, suggestions, steps, published: false };
}
const evidenceRequest = z
  .object({ scope: focus, study: digest, key: metric, page: z.number().int().min(0).max(99999) })
  .strict();
const recordSchema = z
  .object({
    version: z.literal(1),
    id: digest,
    study: digest,
    scope: focus,
    keys: z.array(metric).min(1).max(metric.options.length),
    created: z.number(),
    fileHash: digest,
  })
  .strict();
type Stored = z.infer<typeof recordSchema>;
export const selection = z
  .object({ study: digest, scope: focus, keys: z.array(metric).min(1).max(metric.options.length) })
  .strict();
export const folderName = (scope: Focus, id: string) =>
  "signage-" + (scope.source === "demo" ? "demo-" : "") + scope.category.replace("_", "-") + "-" + id.slice(0, 16);
function markdown(s: Study, chosen: Rule[], id: string, portable = false) {
  const title = s.scope.kind ? s.label + "(가로형)" : s.label + " 가로 간판";
  const demo = s.scope.source === "demo";
  const route = demo
    ? "합성 예제를 사용해 " + title + "의 규칙 검증 과정을 시연할 때만 사용한다. 실제 시안에 적용하지 않는다."
    : title +
      "의 " +
      chosen.map((r) => r.title).join(", ") +
      " 항목을 사용자가 선택한 레퍼런스와 비교하여 조정할 때 사용한다.";
  const lines = [
    "---",
    "name: " + folderName(s.scope, id),
    "description: " + route,
    "---",
    "",
    "# " + title + (demo ? " · 연습 전용" : ""),
    "",
    demo
      ? "합성 시안으로 계산했다. 작업자의 디자인 스타일로 일반화하거나 실제 작업에 적용하지 않는다."
      : portable
        ? "고객 요청과 제작 조건을 우선한다. 검토표와 사용 동의가 유효한지 확인하고 사용자가 지정한 새 시안에서만 참고한다. 이 파일은 자동으로 적용되지 않는다."
        : "고객 요청과 제작 조건을 우선한다. 간판공방에서 근거와 사용 동의가 유효한지 확인하고 사용자가 적용을 선택한 시안에만 참고한다.",
    "",
    "## 적용 범위",
    "",
    `원본 ${s.count}건, 가로세로비 ${s.ratio!.min.toFixed(2)}~${s.ratio!.max.toFixed(2)}. 각 원본은 한 번만 센다.`,
    (demo ? "상호 영역은 연습 시안의 설계에서 가져왔다. " : "상호 영역은 사용자가 확인했다. ") +
      "색과 여백은 미리보기 픽셀의 근사값이다. 서체, 실제 제작 치수, CMYK, 별색, 출력 조건을 추정하지 않는다.",
    ...(chosen.some((r) => typeMetrics.some((key) => key === r.key))
      ? [
          "상호와 겹친 단일 문자 영역에서 확인한 속성만 쓴다. 글자 크기 비율은 글자 크기(pt)를 작업판 높이(pt)로 나눈 값이다. PDF의 글꼴 표기와 크기는 출력용이며 편집 가능 여부나 원래 서식을 보장하지 않는다. 자간은 Illustrator에서 확인한 경우만 사용한다.",
        ]
      : []),
    "",
    "## 선택한 항목",
    "",
    ...chosen.map(
      (r) =>
        `- ${r.title} · ${r.display}. 분석 ${r.train}/${r.trainTotal}건, 별도 확인 ${r.check}/${r.checkTotal}건이 일치했다. 예외 또는 미확인 ${r.exceptions.length}건.`
    ),
    "",
    "## 검토 순서",
    "",
    "1. 상호와 연락처, 물리 치수, 요청 색상을 보존한다.",
    "2. 너비와 높이는 전체 간판 대비 상호의 실제 글자 외곽 비율로 비교한다. 색상 조합은 배경, 주색, 보조색 순서다. 요청에 맞는 항목만 제안하고 다시 렌더링한다.",
    "3. 편집 가능성, 글자 잘림, 로고와 간격, 축소 가독성을 확인한다. 제작 승인은 별도다.",
    "",
    "## 근거",
    "",
    "버전 " + id,
    "",
    "검증 자료, 항목별 예외와 분석 기록은 [rules.json](rules.json)에서 확인한다. 겹치는 사례의 반복 횟수를 품질 점수로 해석하지 않는다.",
    "",
  ];
  return lines.join("\n");
}
const stale = () => new DeskError("근거가 바뀌었거나 스킬을 확인할 수 없어요. 자료를 다시 분석해 주세요.");
const identity = (s: Study, keys: Metric[]) => stableHash({ study: s.id, keys });
export function simulation(s: Study) {
  if (s.scope.source !== "demo" || s.status !== "simulation" || s.canPublish || !s.passed.length) throw stale();
  const id = identity(
    s,
    s.passed.map((r) => r.key)
  );
  return {
    name: folderName(s.scope, id),
    guide: markdown(s, s.passed, id),
    data: {
      id,
      simulation: true,
      applied: false,
      canPublish: false,
      scope: s.scope,
      rules: s.passed,
      trace: s.trace,
      evidence: s.evidence,
    },
  };
}

export class SkillShelf {
  constructor(
    private catalog: Catalog,
    private portable = false
  ) {}
  study(input: Focus) {
    return study(this.catalog.entries(), input);
  }
  discover(origin: Focus["source"]) {
    return discover(this.catalog.entries(), origin);
  }
  evidence(raw: unknown) {
    const request = evidenceRequest.parse(raw);
    const current = this.study(request.scope);
    const rule = current.rules.find((t) => t.key === request.key);
    if (current.id !== request.study || !rule) throw stale();
    const support = new Set(rule.support),
      size = 8,
      offset = request.page * size;
    const examples = current.evidence
      .slice()
      .sort(
        (a, b) =>
          Number(support.has(a.digest)) - Number(support.has(b.digest)) ||
          Number(b.split === "검증") - Number(a.split === "검증")
      );
    if (offset >= examples.length) throw stale();
    const items = examples.slice(offset, offset + size).map((e) => {
      const { entry, preview } = this.catalog.find(e.id);
      const confirmed = entry.review;
      if (!confirmed || entry.sha !== e.digest) throw stale();
      const v = value({ item: entry, confirmed }, rule.key);
      return {
        id: e.id,
        label: entry.file,
        page: entry.page,
        image: dataURL(preview),
        split: e.split,
        match: support.has(e.digest),
        value: v === null ? "미확인" : human(rule.key, v),
        title: confirmed.title,
      };
    });
    return {
      items,
      total: examples.length,
      pages: Math.ceil(examples.length / size),
      exceptions: rule.exceptions.length,
      display: rule.display,
      title: rule.title,
    };
  }
  private home() {
    const p = join(this.catalog.root, "DesignSkills");
    mkdirSync(p, { recursive: true, mode: 0o700 });
    return safeDir(p);
  }
  publish(raw: unknown) {
    const request = selection.parse(raw);
    const s = this.study(request.scope);
    if (!s.canPublish || s.id !== request.study) throw stale();
    const chosen = s.passed.filter((r) => request.keys.includes(r.key));
    if (!chosen.length || chosen.length !== request.keys.length)
      throw new DeskError("검증된 항목을 한 번씩만 선택해 주세요.");
    const keys = chosen.map((r) => r.key),
      id = identity(s, keys);
    const content = markdown(s, chosen, id, this.portable);
    const dir = join(this.home(), folderName(s.scope, id));
    if (existsSync(dir)) {
      const prior = this.catalog.db.prepare("SELECT * FROM skills WHERE id=?").get(id);
      if (!prior || prior.status !== "retired")
        throw new DeskError("같은 근거와 항목으로 만든 스킬이 이미 있어요. 등록 목록을 확인해 주세요.");
      this.check(prior, true);
      this.catalog.transaction(() => {
        this.catalog.db
          .prepare("UPDATE skills SET status='retired' WHERE scope=? AND status='active'")
          .run(JSON.stringify(s.scope));
        this.catalog.db.prepare("UPDATE skills SET status='active' WHERE id=?").run(id);
      });
      return { id, label: s.label };
    }
    const record: Stored = {
      version: 1,
      id,
      study: s.id,
      scope: s.scope,
      keys,
      created: Date.now(),
      fileHash: hash(content),
    };
    const json = JSON.stringify(record);
    const work = mkdtempSync(join(this.home(), "draft-"));
    put(work, "SKILL.md", content);
    put(work, "rules.json", { record, rules: chosen, trace: s.trace, evidence: s.evidence });
    renameSync(work, dir);
    this.catalog.transaction(() => {
      this.catalog.db
        .prepare("UPDATE skills SET status='retired' WHERE scope=? AND status='active'")
        .run(JSON.stringify(s.scope));
      this.catalog.db
        .prepare("INSERT INTO skills VALUES(?,?,?,?,?,'active')")
        .run(id, record.created, JSON.stringify(s.scope), json, hash(json));
    });
    return { id, label: s.label };
  }
  private check(row: Record<string, unknown>, retired = false) {
    if (hash(String(row.json)) !== row.checksum) throw stale();
    const record = recordSchema.parse(JSON.parse(String(row.json)));
    if (
      record.id !== row.id ||
      row.status !== (retired ? "retired" : "active") ||
      record.scope.source !== "local" ||
      JSON.stringify(record.scope) !== row.scope
    )
      throw stale();
    const s = this.study(record.scope);
    const rules = s.passed.filter((r) => record.keys.includes(r.key));
    if (
      s.id !== record.study ||
      !s.canPublish ||
      identity(s, record.keys) !== record.id ||
      rules.length !== record.keys.length
    )
      throw stale();
    const dir = safeDir(join(this.home(), folderName(record.scope, record.id)));
    const file = readLocal(join(dir, "SKILL.md"));
    if (
      hash(file) !== record.fileHash ||
      file.toString("utf8") !== markdown(s, rules, record.id, this.portable) ||
      !isDeepStrictEqual(JSON.parse(readLocal(join(dir, "rules.json")).toString("utf8")), {
        record,
        rules,
        trace: s.trace,
        evidence: s.evidence,
      })
    )
      throw stale();
    return { record, study: s, rules, dir };
  }
  load(id: string) {
    const row = this.catalog.db.prepare("SELECT * FROM skills WHERE id=?").get(digest.parse(id));
    try {
      if (row) return this.check(row);
    } catch {
      throw stale();
    }
    throw stale();
  }
  active() {
    return this.catalog.db
      .prepare("SELECT * FROM skills WHERE status='active' ORDER BY created DESC")
      .all()
      .map((row) => {
        try {
          const s = this.check(row);
          return {
            id: s.record.id,
            label: s.study.label,
            category: s.study.scope.category,
            valid: true,
            count: s.study.count,
            rules: s.rules,
          };
        } catch {
          const parsed = focus.safeParse(JSON.parse(String(row.scope)));
          return {
            id: String(row.id),
            label: parsed.success ? scopeLabel(parsed.data) : "자료 확인 필요",
            valid: false,
            rules: [],
          };
        }
      });
  }
  retire(id: string) {
    this.catalog.db.prepare("UPDATE skills SET status='retired' WHERE id=?").run(digest.parse(id));
  }
}
