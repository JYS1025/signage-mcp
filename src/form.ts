import { z } from "zod";
import { BriefSchema, type Brief, dimensions } from "./brief.js";
import { initialPlan, reviseName } from "./design.js";
import { DeskError } from "./errors.js";

export const projectId = z.string().regex(/^(?:sample|mock-\d{14}-[a-zA-Z0-9]{6})$/);
export const version = z.enum(["v001", "v002"]);
const hex = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/)
  .transform((v) => v.toUpperCase());
const length = z.number().positive().max(57800).finite();
export const fields = z
  .object({
    category: BriefSchema.shape.category,
    businessName: z.string().trim().max(40),
    phone: z.string().trim().max(15).default(""),
    productionWidthMm: length,
    productionHeightMm: length,
    background: hex,
    primary: hex,
    accent: hex,
    namePercent: z.number().int().min(80).max(100),
    logoPercent: z.number().int().min(65).max(115),
    tracking: z.number().int().min(0).max(80).nullable(),
  })
  .strict();
export type Fields = z.infer<typeof fields>;
export function fieldValues(b: Brief): Fields {
  return fields.parse({
    category: b.category,
    businessName: b.businessName,
    phone: b.phone ?? "",
    productionWidthMm: b.productionWidthMm,
    productionHeightMm: b.productionHeightMm,
    background: b.background,
    primary: b.primary,
    accent: b.accent,
    namePercent: b.namePercent ?? 100,
    logoPercent: b.logoPercent ?? 100,
    tracking: b.tracking ?? null,
  });
}
export function asBrief(raw: unknown): Brief {
  const result = fields.safeParse(raw);
  if (!result.success) throw new DeskError("규격과 색상, 크기 설정을 확인해 주세요.");
  const { phone, namePercent, logoPercent, tracking, ...rest } = result.data;
  if (!/^0\d{1,2}-\d{3,4}-\d{4}$/.test(phone) && phone)
    throw new DeskError("전화번호는 02-0000-0000과 같이 입력해 주세요.");
  const parsed = BriefSchema.safeParse({
    ...rest,
    ...(phone ? { phone } : {}),
    ...(namePercent !== 100 ? { namePercent } : {}),
    ...(logoPercent !== 100 ? { logoPercent } : {}),
    ...(tracking !== null ? { tracking } : {}),
  });
  if (!parsed.success)
    throw new DeskError("상호를 두 글자 이상 입력해 주세요. 한글, 영문, 숫자, 기본 기호를 쓸 수 있어요.");
  const b = parsed.data;
  if (b.productionWidthMm / b.productionHeightMm < 2.8 || b.productionWidthMm / b.productionHeightMm > 7)
    throw new DeskError("가로가 세로의 2.8~7배여야 해요. 예를 들어 4000 × 900 mm로 입력해 주세요.");
  try {
    const d = dimensions(b);
    if (d.previewScalePercent > 776)
      throw new DeskError("현재 방식으로는 이 규격의 큰 미리보기를 만들 수 없어요. 너비를 확인해 주세요.");
    const plan = initialPlan(b);
    reviseName(plan, b, (b.namePercent ?? 100) / 100, b.tracking ?? 26);
  } catch (e) {
    if (e instanceof DeskError) throw e;
    if (e instanceof Error && /배경 대비/.test(e.message))
      throw new DeskError("글자 또는 포인트 색과 배경이 비슷해요. 대비가 더 큰 색을 골라 주세요.");
    throw new DeskError("이 크기에는 글자가 맞지 않아요. 상호 길이와 간판 크기, 여백을 확인해 주세요.");
  }
  return b;
}
