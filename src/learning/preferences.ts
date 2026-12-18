import { labels } from "../catalog/features.js";
import { hash } from "../checkpoint.js";
import { metricNames } from "../catalog/lab.js";
import type { Change, History, Lesson, Profile } from "./journal.js";
import { reasons } from "./journal.js";
import type { Context } from "./revision.js";
import { axes } from "./vision.js";
import { concepts, describeTrait, type Traits } from "./visual-study.js";
import { fitRanker } from "./ranker.js";

export function personal(reason: Lesson["reason"]) {
  return reason === "brand" || reason === "site" || reason === "customer";
}
const names = {
  namePercent: "상호 크기 설정",
  logoPercent: "로고 크기 설정",
  tracking: "자간",
  scale: "상대 크기",
  dx: "가로 이동",
  dy: "세로 이동",
  letterGap: "자간 변화",
};
export const changesText = (changes: Change[]) =>
  changes.map(({ key, from, to }) => {
    if (key === "dx" || key === "dy")
      return (
        names[key] +
        "   " +
        (key === "dx" ? (to > 0 ? "오른쪽" : "왼쪽") : to > 0 ? "아래" : "위") +
        " " +
        Math.abs(to) / 100 +
        "% (" +
        (key === "dx" ? "가로" : "세로") +
        " 기준)"
      );
    const unit = key === "tracking" || key === "letterGap" ? "" : "%";
    return names[key] + "   " + from + unit + " → " + to + unit;
  });
export const scopeName = (s: Pick<Lesson, "category" | "kind">) =>
  labels.category[s.category] + " · " + labels.kind[s.kind];
export function description(v: Lesson | Profile) {
  if (v.type === "guide")
    return (
      scopeName(v) +
      "    " +
      v.folder +
      "    " +
      [...v.metrics.map((m) => metricNames[m.key]), ...v.rules.map(describeTrait)].join(", ")
    );
  const object = { draft: "채팅 시안", name: "사본의 상호", logo: "사본의 로고", phone: "사본의 연락처" };
  return [
    scopeName(v),
    object[v.role],
    changesText(v.changes).join(", "),
    v.decision === "accept" ? "채택" : "반려",
    reasons[v.reason],
    v.pair ? (v.pair.preferred === "after" ? "수정안 선호" : "이전 안 선호") : "",
    personal(v.reason)
      ? "이번 주문에만 해당"
      : v.assisted && v.decision === "accept"
        ? "제안 재채택 · 근거 제외"
        : "",
  ]
    .filter(Boolean)
    .join("    ");
}
export function visualComparison(guide: Profile, traits: Traits) {
  return guide.rules.map((r) => {
    const signal = traits[r.key],
      match = signal === r.target;
    return (
      (signal === null ? "미확인" : match ? "비슷함" : "다름") +
      "    " +
      describeTrait(r) +
      "    " +
      concepts[r.key].tips[r.target]
    );
  });
}
export function captions(before: Traits, after: Traits) {
  return axes.map((k) => {
    const c = concepts[k];
    const name = (n: Traits[typeof k]) => (n === null ? "미확인" : c.names[n]);
    return c.label + "    " + name(before[k]) + " → " + name(after[k]);
  });
}
export type Query = Context &
  Pick<Lesson, "category" | "kind"> & {
    tone?: Lesson["tone"];
    traits?: Traits;
    current?: { namePercent: number; logoPercent: number; tracking: number };
  };
const pattern = (v: Lesson) =>
  v.changes
    .map((c) => c.key + (c.to > c.from ? "+" : "-"))
    .sort()
    .join(",");
const comparable = (q: Query, l: Lesson) => {
  if (
    q.source !== l.source ||
    q.role !== l.role ||
    q.category !== l.category ||
    q.kind !== l.kind ||
    personal(l.reason)
  )
    return false;
  if (
    Math.abs(q.length - l.length) > 2 ||
    Math.max(q.ratio / l.ratio, l.ratio / q.ratio) > 1.15 ||
    Math.abs(q.width - l.width) > 0.16 ||
    Math.abs(q.height - l.height) > 0.2
  )
    return false;
  if (q.traits) {
    if (q.tone !== l.tone) return false;
    const shared = axes.filter((k) => q.traits![k] !== null && l.prior[k] !== null);
    if (!shared.length || shared.some((k) => q.traits![k] !== l.prior[k])) return false;
  }
  return true;
};
// Only inputs the decision can use are rechecked when a ticket crosses into Illustrator.
// A new, unrelated order or the explicit acceptance of this suggestion is not new support.
function eligibleForRecall(q: Query, l: Lesson, own: string) {
  return comparable(q, l) && (l.decision === "reject" || (!l.assisted && l.job !== own));
}
export function evidenceKey(view: History, q: Query, folder?: string) {
  const own = view.identify(q.name);
  return hash(
    JSON.stringify(
      view.live.filter(({ value: l }) => (l.type === "guide" ? l.folder === folder : eligibleForRecall(q, l, own)))
    )
  );
}
export type Vote = {
  options: Change[][];
  ranker?: ReturnType<typeof fitRanker>;
  eligible: number;
  support: number;
  vetoes: number;
  why: string;
  rows: number[];
};
// Pick the observed combination nearest to the coordinate-wise median. Do not invent a
// combination of independent changes or turn a rejection into support for its opposite.
function nearestFirst(items: Lesson[]) {
  const columns = items[0]!.changes.map(({ key }) => {
    const values = items.map((x) => x.changes.find((c) => c.key === key)!.to).sort((a, b) => a - b);
    return { key, mid: values[Math.floor(values.length / 2)]!, span: Math.max(1, values.at(-1)! - values[0]!) };
  });
  const distance = (v: Lesson) =>
    columns.reduce((d, c) => d + Math.abs(v.changes.find((a) => a.key === c.key)!.to - c.mid) / c.span, 0);
  return [...items].sort((a, b) => distance(a) - distance(b));
}
export function recall(view: History, q: Query): Vote {
  const own = view.identify(q.name);
  const groups = new Map<string, Array<{ row: number; lesson: Lesson }>>();
  const objections: Lesson[] = [];
  const jobs = new Set<string>();
  for (const { row, value: l } of [...view.live].reverse()) {
    if (l.type !== "lesson" || !eligibleForRecall(q, l, own) || jobs.has(l.job)) continue;
    jobs.add(l.job);
    if (l.decision === "reject") {
      objections.push(l);
      continue;
    }
    const key = pattern(l),
      group = groups.get(key) ?? [];
    group.push({ row, lesson: l });
    groups.set(key, group);
  }
  const eligible = [...groups.values()].reduce((n, g) => n + g.length, 0);
  const winning = [...groups.values()].sort((a, b) => b.length - a.length)[0] ?? [];
  const support = winning.length,
    rows = winning.map((x) => x.row);
  const hold = (why: string, vetoes = 0): Vote => ({ options: [], eligible, support, vetoes, why, rows });
  if (eligible < 3) return hold("서로 다른 상호에서 직접 채택한 비슷한 수정이 3건 이상 필요합니다.");
  if (support < 3 || support / eligible < 0.75) return hold("같은 항목과 방향으로 모인 근거가 부족합니다.");
  const ranked = nearestFirst(winning.map((x) => x.lesson));
  const vetoes = objections.filter((o) =>
    ranked[0]!.changes.some((c) =>
      o.changes.some((x) => x.key === c.key && Math.sign(x.to - x.from) === Math.sign(c.to - c.from))
    )
  ).length;
  if (vetoes) return hold("같은 방향을 반려한 예가 있어 제안을 보류합니다.", vetoes);
  const options: Change[][] = [];
  candidate: for (const best of ranked) {
    const changes: Change[] = [];
    for (const c of best.changes) {
      if (q.current) {
        if (c.key !== "namePercent" && c.key !== "logoPercent" && c.key !== "tracking")
          return hold("대상 설정이 달라 보류합니다.");
        const from = q.current[c.key];
        if (
          Math.sign(c.to - from) !== Math.sign(c.to - c.from) ||
          Math.abs(from - c.from) > (c.key === "tracking" ? 15 : 5)
        )
          continue candidate;
        changes.push({ ...c, from });
      } else changes.push(c);
    }
    if (!options.some((o) => JSON.stringify(o) === JSON.stringify(changes))) options.push(changes);
    if (options.length === 3) break;
  }
  if (!options.length) return hold("이미 비슷한 값이거나 이전과 시작 설정이 달라 보류합니다.");
  const why =
    [...new Set(winning.map((s) => reasons[s.lesson.reason]))].join(", ") +
    " 관련 채택 사례를 중간값에 가까운 순서로 검토합니다.";
  const keys = (l: Lesson) =>
    l.changes
      .map((c) => c.key)
      .sort()
      .join(",");
  const pairs = new Set([...winning.map((x) => x.lesson), ...objections]);
  const ranker =
    q.source === "draft"
      ? fitRanker(
          view.live.flatMap(({ value: v }) =>
            v.type === "lesson" &&
            v.pair &&
            !v.assisted &&
            v.job !== own &&
            pairs.has(v) &&
            keys(v) === keys(ranked[0]!)
              ? [v.pair]
              : []
          )
        )
      : undefined;
  return { options, eligible, support, vetoes: 0, why, rows, ranker };
}
