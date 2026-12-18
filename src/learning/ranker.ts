import { z } from "zod";
import { axes } from "./vision.js";
import type { Analyzed } from "./revision.js";

export const preferred = z.enum(["before", "after"]);
// Only coarse differences leave the renderer. This deliberately excludes identities, raw pixels,
// absolute document dimensions, text, model embeddings and the user's wording.
const signals = [
  "상호 너비",
  "상호 높이",
  "심볼 높이",
  "상호와 심볼 사이",
  "축소한 상호 높이",
  "좌우 여백 차이",
  "전경 비율",
];
export const comparison = z
  .object({
    version: z.literal(1),
    preferred,
    delta: z.array(z.number().finite().min(-1).max(1)).length(signals.length + axes.length),
  })
  .strict();
export type Pair = z.infer<typeof comparison>;
export function pairDelta(before: Analyzed, after: Analyzed) {
  const values = (d: Analyzed) => {
    const obs = d.report.observations[1]!;
    return [
      d.view.width / 0.15,
      d.view.height / 0.15,
      obs.symbol.height / obs.height / 0.2,
      obs.gap / obs.width / 0.05,
      d.report.geometry.thumbnailNamePx / 10,
      obs.imbalance / 0.05,
      d.reading.observation.item.observed.inkFraction / 0.15,
    ];
  };
  const a = values(before),
    b = values(after);
  const changes = b.map((v, i) => Math.max(-1, Math.min(1, Math.round((v - a[i]!) * 1000) / 1000)));
  for (const k of axes) {
    const x = before.reading.traits[k],
      y = after.reading.traits[k];
    changes.push(x === null || y === null ? 0 : y - x);
  }
  return changes;
}
const product = (weights: number[], x: number[]) => weights.reduce((s, w, i) => s + w * x[i]!, 0);
// One logistic preference update per pair, in chronological order. Replaying a bounded
// history makes later withdrawals exact without a second store of stale learned weights.
function fit(pairs: Pair[]) {
  const weights = Array<number>(signals.length + axes.length).fill(0);
  for (const p of pairs) {
    const y = p.preferred === "after" ? 1 : -1;
    const step = (0.35 * y) / (1 + Math.exp(y * product(weights, p.delta)));
    for (let i = 0; i < weights.length; i++) weights[i] = 0.99 * weights[i]! + step * p.delta[i]!;
  }
  return (delta: number[]) => product(weights, delta);
}

export function fitRanker(entries: Pair[]) {
  const cases = entries.slice(-24);
  const plus = cases.filter((p) => p.preferred === "after").length,
    minus = cases.length - plus;
  if (cases.length < 6 || Math.min(plus, minus) < 2) return;
  // Each held-out business is evaluated once. Ambiguous predictions count as misses.
  let pos = 0,
    neg = 0;
  for (const [i, p] of cases.entries()) {
    const score = fit(cases.filter((_, j) => j !== i))(p.delta);
    if (p.preferred === "after" && score > 1e-6) pos++;
    if (p.preferred === "before" && score < -1e-6) neg++;
  }
  if ((pos + neg) / cases.length < 0.75 || pos / plus < 0.6 || neg / minus < 0.6) return;
  return { count: cases.length, hits: pos + neg, score: fit(cases) };
}
