import { z } from "zod";
import { DeskError } from "../errors.js";
import { letter } from "../illustrator/selection.js";
import { sector } from "../catalog/features.js";
import { reason, reviewId, rowId, signType, verdict, objectRole } from "./journal.js";
import { preferred } from "./ranker.js";

// MCP advertises a flat object. Parse one exact command at the application boundary.
const pin = z.number().int().min(100000).max(999999);
export const memoryCode = pin
  .optional()
  .describe("사용자가 추천표에서 읽고 승인한 제안번호만 사용. 변경안을 만들며 아직 실행하지 않음");
const mode = z.enum(["draft", "illustrator"]);
const choice = { decision: verdict, reason, preferred: preferred.optional() };
const selected = { title: letter, target: letter, role: objectRole, category: sector };
const scope = { source: mode, kind: signType };
export const memoryInput = z
  .object({
    action: z.enum(["review", "remember", "suggest", "history", "withdraw", "cancel"]),
    source: mode.optional(),
    kind: signType.optional(),
    category: sector.optional(),
    title: letter.optional(),
    target: letter.optional(),
    role: objectRole.optional(),
    decision: verdict.optional(),
    preferred: preferred
      .optional()
      .describe(
        "직접 만든 채팅 시안에 한해 사용자가 비교 선호를 명시한 경우만. 이전 안이 더 좋음 before, 수정안이 더 좋음 after. 단순 채택·반려만으로 추정하지 않음"
      ),
    reason: reason.optional(),
    guide: reviewId.optional().describe("채팅 시안에만 사용자가 알려 준 ‘검토-’로 시작하는 폴더 이름 전체"),
    code: pin.optional().describe("기록표 또는 이력에서 사용자가 직접 알려 준 번호"),
    row: rowId.optional(),
    localPreview: z
      .boolean()
      .optional()
      .describe("채팅에 직접 입력한 시안의 로컬 전후 PNG를 사용자가 요청한 경우만"),
  })
  .strict();
const command = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("review"),
      ...scope,
      ...choice,
      category: sector.optional(),
      title: letter.optional(),
      target: letter.optional(),
      role: objectRole.optional(),
      localPreview: z.boolean().optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal("suggest"),
      ...scope,
      category: sector.optional(),
      title: letter.optional(),
      target: letter.optional(),
      role: objectRole.optional(),
      guide: reviewId.optional(),
      localPreview: z.boolean().optional(),
    })
    .strict(),
  z.object({ action: z.literal("remember"), code: pin }).strict(),
  z.object({ action: z.literal("history") }).strict(),
  z.object({ action: z.literal("withdraw"), code: pin, row: rowId }).strict(),
  z.object({ action: z.literal("cancel") }).strict(),
]);
export type Request = Extract<z.infer<typeof command>, { source: string }>;
const identification = z.object(selected).strict();
export function identify(request: Request) {
  const { category, title, target, role } = request;
  if (request.source === "draft") {
    if ([category, title, target, role].some((x) => x !== undefined)) throw invalid();
    return;
  }
  if (request.localPreview !== undefined || ("guide" in request && request.guide !== undefined)) throw invalid();
  const result = identification.safeParse({ category, title, target, role });
  if (!result.success)
    throw new DeskError(
      "사본은 업종, 간판 종류, 선택한 상호 글자 번호, 변경 대상 번호와 역할을 직접 확인해 주세요."
    );
  return result.data;
}
const invalid = () =>
  new DeskError("한 단계씩 요청해 주세요. 채팅 시안은 종류만, 사본은 업종과 선택한 상호·대상·역할도 필요합니다.");

export function parseCommand(input: unknown) {
  const result = command.safeParse(input);
  if (!result.success) throw invalid();
  return result.data;
}
