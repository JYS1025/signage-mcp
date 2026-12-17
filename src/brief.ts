import { z } from "zod";
import { toPoints } from "#mcp/utils/units.js";

const color = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/)
  .transform((s) => s.toUpperCase());
const length = z.number().positive().finite();
export const BriefSchema = z
  .object({
    category: z.enum(["dental_clinic", "academy", "hospital", "shop"]),
    businessName: z
      .string()
      .trim()
      .transform((s) => s.normalize("NFC"))
      .pipe(
        z
          .string()
          .min(2)
          .max(40)
          .regex(/^[가-힣A-Za-z0-9 &·().-]+$/)
      ),
    productionWidthMm: length,
    productionHeightMm: length,
    workingScale: z.number().positive().max(1).optional(),
    logoPercent: z.number().int().min(65).max(115).optional(),
    namePercent: z.number().int().min(80).max(100).optional(),
    tracking: z.number().int().min(0).max(80).optional(),
    phone: z
      .string()
      .regex(/^0\d{1,2}-\d{3,4}-\d{4}$/)
      .optional(),
    background: color.default("#FFFFFF"),
    primary: color.default("#112F54"),
    accent: color.default("#009D99"),
    logo: z.literal("test-vector").default("test-vector"),
    font: z.literal("Pretendard-ExtraBold").default("Pretendard-ExtraBold"),
  })
  .strict();
export type Brief = z.infer<typeof BriefSchema>;

const dimension = /([+-]?\d+(?:\.\d+)?)\s*(밀리미터|센티미터|센티|미터|mm|cm|m)/giu;
const factors: Record<string, number> = {
  밀리미터: 1,
  센티미터: 10,
  센티: 10,
  미터: 1000,
  mm: 1,
  cm: 10,
  m: 1000,
};

// A small, intentionally explicit grammar for the dental fixture. Never guess a missing unit or name.
export function parseKorean(input: string): Brief {
  const text = input.normalize("NFC").replace(/(?<=\d),(?=\d{3}(?:\D|$))/gu, "");
  const dims = [...text.matchAll(dimension)];
  if (dims.length !== 2 || dims.some((d) => /[\d.,]/.test(text[d.index! - 1] ?? "")))
    throw Error("가로와 세로 두 값에 각각 mm, cm 또는 m 단위를 써 주세요.");
  const labels = dims.map((d) => text.slice(0, d.index).match(/(가로|세로)\s*[:=]?\s*$/)?.[1]);
  if (labels.some(Boolean) && (!labels.includes("가로") || !labels.includes("세로")))
    throw Error("가로와 세로를 한 번씩 지정해 주세요.");
  if (
    !labels.some(Boolean) &&
    !/^\s*[×xX*]\s*$/.test(text.slice(dims[0]!.index! + dims[0]![0].length, dims[1]!.index))
  )
    throw Error("가로, 세로 또는 × 기호가 필요합니다.");
  const mm = dims.map((d) => Number(d[1]) * factors[d[2]!.toLowerCase()]!);
  if (labels[0] === "세로") mm.reverse();
  const explicit = text.match(/(?:상호명?|이름)\s*[:=]?\s*["“「]([^"”」]+)["”」]/u);
  const names = [...text.matchAll(/([가-힣a-zA-Z0-9·]{1,30}치과(?:의원)?)(?=\s|["”」,.]|$)/gu)];
  if (names.length !== 1 && !explicit) throw Error("치과 상호 한 곳을 명확히 입력해 주세요.");
  const phones = [...text.matchAll(/(?<![\d-])0\d{1,2}-\d{3,4}-\d{4}(?![\d-])/g)];
  if (phones.length > 1 || (/(전화|연락처|\d{7,})/.test(text) && !phones.length))
    throw Error("전화번호를 하이픈을 포함해 한 번만 지정해 주세요.");
  const remaining = text
    .replace(explicit?.[0] ?? names[0]![0], "")
    .replace(dimension, "")
    .replace(phones[0]?.[0] ?? "", "")
    .replace(
      /기존에\s*작업했던\s*치과\s*간판들\s*참고해서|흰색\s*(?:배경|바탕)에?|남색\s*위주로|깔끔하고|고급스럽게|청록색\s*포인트/gu,
      ""
    )
    .replace(/가로|세로|간판|전화번호|연락처|전화|만들어\s*줘|짜리|해\s*줘|[\s,:=.×xX*]/gu, "");
  if (remaining)
    throw Error("지원하는 예제 문법을 벗어납니다. 문구가 생략되지 않도록 구조화된 의뢰서로 지정해 주세요.");
  return BriefSchema.parse({
    category: "dental_clinic",
    businessName: explicit?.[1] ?? names[0]![1],
    productionWidthMm: mm[0],
    productionHeightMm: mm[1],
    ...(phones[0] ? { phone: phones[0][0] } : {}),
  });
}

export function dimensions(b: Brief) {
  const { productionWidthMm: w, productionHeightMm: h } = b;
  const scale =
    b.workingScale ?? (toPoints(Math.max(w, h), "mm") <= 16383 && toPoints(h * 0.75, "mm") <= 1296 ? 1 : 0.1);
  const width = toPoints(w * scale, "mm"),
    height = toPoints(h * scale, "mm");
  if (![width, height].every((v) => v >= 1 && v <= 16383))
    throw Error("작업 문서가 1~16,383pt를 벗어납니다. 축척을 확인하세요.");
  return {
    productionWidthMm: w,
    productionHeightMm: h,
    workingScale: scale,
    documentWidthMm: w * scale,
    documentHeightMm: h * scale,
    widthPt: width,
    heightPt: height,
    enlargement: 1 / scale,
    previewWidthPx: 2400,
    previewScalePercent: 240000 / width,
    previewPpiAtFullSize: (2400 * 25.4) / w,
    printProfile: null,
    rasterEffectsPpi: null,
    outputApproved: false,
  };
}
export type Dimensions = ReturnType<typeof dimensions>;
export const example =
  "가로 4미터, 세로 90센티짜리 서울바른치과 간판 만들어줘. 기존에 작업했던 치과 간판들 참고해서 깔끔하고 고급스럽게. 흰색 배경에 남색 위주로 해줘.";
