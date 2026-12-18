import { PNG } from "pngjs";
import { z } from "zod";
import { analyzePixels, family, type Measured, type Review } from "../catalog/features.js";
import { repeated, type Sample, type studyWithCases } from "../catalog/lab.js";
import { axes, axis, modelId, normalize, similarity, type Axis, type Vision } from "./vision.js";

export const concepts = {
  simplicity: {
    label: "장식 밀도",
    names: ["간결한 구성", "장식이 많은 구성"],
    tips: [
      "배경 장식과 보조 문구가 상호보다 먼저 눈에 들어오는지 살피세요.",
      "장식과 글자 윤곽 사이 간격을 살피세요.",
    ],
  },
  emphasis: {
    label: "정보 위계",
    names: ["큰 글자 중심", "그림 중심"],
    tips: [
      "축소해도 로고보다 상호를 먼저 읽을 수 있는지 확인하세요.",
      "그림과 상호가 겹치지 않도록 공간을 따로 두세요.",
    ],
  },
  temperature: {
    label: "색감",
    names: ["파랑·초록 중심", "빨강·주황 중심"],
    tips: [
      "요청 색을 먼저 지키고 차가운 계열이 주색으로 보이는지 확인하세요.",
      "요청 색을 먼저 지키고 따뜻한 계열이 주색으로 보이는지 확인하세요.",
    ],
  },
  variety: {
    label: "색의 수",
    names: ["제한된 색 구성", "다채로운 구성"],
    tips: [
      "작은 장식까지 색을 늘리기 전에 주색과 보조색만으로 구분되는지 보세요.",
      "여러 색을 써도 상호와 배경이 분리되는지 보세요.",
    ],
  },
} as const;
export const polarity = z.union([z.literal(0), z.literal(1)]);
export const visualRule = z.object({ key: axis, target: polarity }).strict();
export type VisualRule = z.infer<typeof visualRule>;
export const traitSchema = z
  .object({
    simplicity: polarity.nullable(),
    emphasis: polarity.nullable(),
    temperature: polarity.nullable(),
    variety: polarity.nullable(),
  })
  .strict();
export type Traits = z.infer<typeof traitSchema>;
type Ground = { observed: Measured; title: Review["title"]; logo: Review["logo"] };
export const thresholds = { simplicity: 0.012, emphasis: 0.006, temperature: 0.015, variety: 0.006 };
export function describeTrait(rule: VisualRule) {
  const item = concepts[rule.key];
  return item.label + " · " + item.names[rule.target];
}
// Count only colors covering at least 0.6% of the board. This is a coarse guard against e.g. a
// sparkly, multi-colored background receiving a high score for the word "minimalist".
function colors(rgba: Buffer) {
  const bins = new Uint32Array(512);
  for (let i = 0; i < rgba.length; i += 4) {
    const key = (rgba[i]! >> 5) * 64 + (rgba[i + 1]! >> 5) * 8 + (rgba[i + 2]! >> 5);
    bins[key] = bins[key]! + 1;
  }
  return bins.filter((v) => v >= (rgba.length / 4) * 0.006).length;
}
export function interpret(margins: Record<Axis, number>, ground: Ground, count: number): Traits {
  const o = ground.observed;
  const output: Traits = { simplicity: null, emphasis: null, temperature: null, variety: null };
  const w = ground.title?.[2] ?? 0,
    h = ground.title?.[3] ?? 0;
  const main = o.tint === "neutral" ? family(o.colors.background) : o.tint;
  const guards: Record<Axis, [boolean, boolean]> = {
    simplicity: [count <= 6 && o.inkFraction < 0.4, count >= 8 || o.inkFraction > 0.45],
    emphasis: [
      w >= 0.45 && w * h >= 0.1,
      w > 0 && w <= 0.4 && ["left", "right", "above"].includes(ground.logo ?? ""),
    ],
    temperature: [["blue", "teal", "green"].includes(main), ["red", "warm"].includes(main)],
    variety: [count <= 5, count >= 8],
  };
  if (!o.validPalette) return output;
  for (const k of axes) {
    const value = margins[k],
      direction = value > 0 ? 0 : 1;
    if (Number.isFinite(value) && Math.abs(value) >= thresholds[k] && guards[k][direction]) output[k] = direction;
  }
  return output;
}

export async function readDesign(
  model: Vision,
  image: Buffer,
  ground?: Ground,
  confirmed?: Partial<Pick<Ground, "title" | "logo">>
) {
  const { margins, vector } = await model.encode(image);
  const { width, height, data } = PNG.sync.read(image);
  let mood: Review["mood"] = "unknown";
  if (!ground) {
    const found = analyzePixels(width, height, data, { width, height, unit: "px" }, "");
    mood = found.estimated.mood;
    ground = { observed: found.observed, title: found.estimated.title, logo: found.estimated.logo, ...confirmed };
  }
  const observation = {
    item: { observed: ground.observed },
    confirmed: { mood, logo: ground.logo, title: ground.title },
  };
  return { vector, traits: interpret(margins, ground, colors(data)), tone: ground.observed.tone, observation };
}
type Meaning = Awaited<ReturnType<typeof readDesign>>;
export type VisualStudy = {
  representative: string;
  rules: Array<
    VisualRule & {
      train: number;
      total: number;
      check: number;
      held: number;
      pass: boolean;
      different: string[];
      unknown: string[];
      support: string[];
    }
  >;
};
export async function studyPictures(
  cases: ReturnType<typeof studyWithCases>,
  preview: (digest: string) => Buffer,
  model: Vision
): Promise<VisualStudy | undefined> {
  const { train, hold } = cases;
  if (train.length < 3 || hold.length < 2 || cases.result.scope.source !== "local") return;
  const readings = new Map<string, Meaning>();
  for (const { item, confirmed } of [...train, ...hold]) {
    if (!confirmed.verified || !confirmed.allowLearning || item.source !== "local") throw Error("자료 검토 필요");
    const bytes = preview(item.sha);
    readings.set(
      item.sha,
      await readDesign(model, bytes, { observed: item.observed, title: confirmed.title, logo: confirmed.logo })
    );
  }
  const get = (s: Sample) => readings.get(s.item.sha)!;
  const center = normalize(
    train.reduce((sum, s) => sum.map((v, i) => v + get(s).vector[i]!), Array<number>(512).fill(0))
  );
  const closest = [...train].sort(
    (a, b) => similarity(get(b).vector, center) - similarity(get(a).vector, center)
  )[0]!;
  const rules: VisualStudy["rules"] = [];
  for (const key of axes) {
    const value = (s: Sample) => get(s).traits[key];
    const count = (set: Sample[], t: number) => set.filter((s) => value(s) === t).length;
    const target = count(train, 0) >= count(train, 1) ? 0 : 1;
    const yes = count(train, target),
      check = count(hold, target);
    const refs = (v: number | null) => [...train, ...hold].filter((s) => value(s) === v).map((s) => s.item.sha);
    rules.push({
      key,
      target,
      train: yes,
      total: train.length,
      check,
      held: hold.length,
      pass: repeated(yes, train.length, check, hold.length),
      support: refs(target),
      different: refs(1 - target),
      unknown: refs(null),
    });
  }
  return { representative: closest.item.sha, rules };
}

export function visualReport(evidence: VisualStudy, refs: (hashes: string[]) => string) {
  return [
    "그림과 설명을 함께 비교한 결과",
    "분석한 그림 중 전체 모양을 대표하는 예    " + refs([evidence.representative]),
    "CLIP으로 고정된 두 설명을 비교하고 색과 상호 영역도 확인했습니다. 차이가 작거나 측정과 어긋나면 미확인으로 둡니다.",
    "표시한 건수는 이 묶음의 일치 횟수입니다. 선호나 완성도를 증명하지 않습니다.",
    "",
    ...evidence.rules.flatMap((r) => [
      r.pass ? "저장 가능    " + describeTrait(r) : "보류    " + concepts[r.key].label,
      `  분석 ${r.train}/${r.total}건    별도 확인 ${r.check}/${r.held}건`,
      "  다르게 보임    " + refs(r.different) + "    미확인    " + refs(r.unknown),
      ...(r.pass ? ["  " + concepts[r.key].tips[r.target]] : []),
      "",
    ]),
    "직접 고른 시각 항목만 저장합니다. 저장 후 내-디자인-스킬.txt 맨 아래에 새 시안과 비교할 때 쓸 문장이 나옵니다.",
    "모델    " + modelId,
    "",
  ];
}
