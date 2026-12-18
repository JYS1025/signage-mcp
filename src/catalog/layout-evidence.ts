import { testHypothesis, type Sample, type studyWithCases } from "./lab.js";
import { limit } from "./review-sheet.js";

// Normalized business-name boxes only. Neither colour nor logo participates in the partition.
function distance(a: Sample, b: Sample) {
  const [x, y, w, h] = a.confirmed.title!;
  const [u, v, p, q] = b.confirmed.title!;
  const width = Math.max(0, Math.min(x + w, u + p) - Math.max(x, u));
  const height = Math.max(0, Math.min(y + h, v + q) - Math.max(y, v));
  const intersection = width * height;
  return 1 - intersection / (w * h + p * q - intersection);
}

// Exhaustive at this scale (at most 30 training cards). Keep the first optimum in digest order.
function medoids(train: Sample[]) {
  const distances = train.map((a) => train.map((b) => distance(a, b)));
  let one = 0,
    best = Infinity,
    pair: [number, number] = [0, 1],
    joint = Infinity;
  for (let i = 0; i < train.length; i++) {
    const row = distances[i]!;
    const cost = row.reduce((sum, d) => sum + d, 0);
    if (cost < best - 1e-9) {
      one = i;
      best = cost;
    }
    for (let j = i + 1; j < train.length; j++) {
      const loss = row.reduce((sum, d, k) => sum + Math.min(d, distances[j]![k]!), 0);
      if (loss < joint - 1e-9) {
        pair = [i, j];
        joint = loss;
      }
    }
  }
  return { representative: train[one]!.item.sha, a: train[pair[0]]!, b: train[pair[1]]! };
}

// Require a unique majority overlap with one fixed representative. Never drop an ambiguous
// case, reassign the holdout, or try a different pair after seeing the validation cases.
function assign(rows: Sample[], a: Sample, b: Sample, minimum: number) {
  const left: Sample[] = [],
    right: Sample[] = [];
  for (const row of rows) {
    const first = distance(row, a) < 0.5,
      second = distance(row, b) < 0.5;
    if (first === second) return null;
    (first ? left : right).push(row);
  }
  return left.length >= minimum && right.length >= minimum ? { left, right } : null;
}

// This read-only diagnostic is local to the current review. Never a publishable Rule or a new split.
export function layoutEvidence({ result, train, hold }: ReturnType<typeof studyWithCases>) {
  if (result.scope.source !== "local" || !hold.length || result.count > limit) return null;
  const { representative, a, b } = medoids(train);
  if (train.length < 6 || hold.length < 4)
    return { representative, reason: "두 배치를 따로 확인할 그림이 부족합니다." };
  const fit = assign(train, a, b, 3);
  if (!fit) return { representative, reason: "상호 배치가 두 묶음으로 뚜렷하게 나뉘지 않습니다." };
  const check = assign(hold, a, b, 2);
  if (!check) return { representative, reason: "따로 둔 그림에서 두 배치를 모두 확인하기 어렵습니다." };
  const keys = ["logo", "tone", "tint", "palette"] as const;
  const comparisons = keys.flatMap((key) => {
    const first = testHypothesis(key, fit.left, check.left);
    const second = testHypothesis(key, fit.right, check.right);
    return first.pass && second.pass ? [{ first, second, shared: first.target === second.target }] : [];
  });
  return {
    representative,
    groups: [
      { representative: a.item.sha, train: fit.left.length, check: check.left.length },
      { representative: b.item.sha, train: fit.right.length, check: check.right.length },
    ],
    comparisons,
  };
}
