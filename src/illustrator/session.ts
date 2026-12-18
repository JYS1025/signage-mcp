import { randomUUID } from "node:crypto";
import { z } from "zod";
import { OperationQueue } from "#mcp/illustrator/bridge/queue.js";
import { asBrief, fields, version } from "../form.js";
import { DeskError } from "../errors.js";
import { buildDraft } from "./draft.js";
import type { MemorySession } from "../learning/memory.js";
import { memoryCode } from "../learning/protocol.js";
import { dimensions } from "../brief.js";
import { changes, checkEdits, describe, describeEdit, localEdits, prompt, type Snapshot } from "./selection.js";
import { problem } from "./script.js";
import { training } from "./training.js";
import type { Host, Work } from "./adapter.js";

const empty = z.object({}).strict();
const handle = z.string().uuid();
const includePreview = z
  .boolean()
  .optional()
  .describe("사용자가 채팅에서 로컬 시안 보기를 요청한 경우만 사용한다.");
const form = fields.extend({
  namePercent: fields.shape.namePercent.default(100),
  logoPercent: fields.shape.logoPercent.default(100),
  tracking: fields.shape.tracking.default(null),
  primary: fields.shape.primary.default("#112F54"),
  accent: fields.shape.accent.default("#009D99"),
  background: fields.shape.background.default("#FFFFFF"),
});
export const inputs = {
  signage_status: empty,
  signage_selection: z.object({ practice: z.boolean().default(false) }).strict(),
  signage_plan_edit: z
    .object({ selection: handle, edits: changes.optional(), prompt: prompt.optional(), includePreview })
    .strict(),
  signage_plan_new: z.object({ form, version: version.default("v002"), includePreview }).strict(),
  signage_apply: z.object({ ticket: handle }).strict(),
  signage_clear: empty,
};
export type Tool = keyof typeof inputs;
export const learningInputs = {
  ...inputs,
  signage_plan_new: inputs.signage_plan_new.extend({ memoryCode }),
  signage_plan_edit: inputs.signage_plan_edit.extend({ memoryCode }),
};
export const names = Object.keys(inputs) as Tool[];
export const serverId = { name: "signage-illustrator", version: "0.4.0" };
export const help: Record<Tool, string> = {
  signage_status: "실행 중인 Illustrator와 연결 방식만 확인한다. 문서를 읽거나 프로그램을 자동 실행하지 않는다.",
  signage_selection:
    "저장한 AI 안에서 사용자가 직접 선택한 항목 1~4개만 읽는다. 외부 MCP는 Illustrator 확인 후 익명 정보만 받는다. practice=true는 합성 연습으로 Illustrator에 연결하지 않는다.",
  signage_plan_edit:
    "selection과 한글 prompt 또는 edits 중 하나로 복사본 변경안을 만든다. scale은 현재 대비 %, dxMm은 오른쪽 +, dyMm은 아래 +, 둘 다 작업 문서 mm다. tracking은 자간 변화다. 문구는 사용자가 지정한 값만 허용한다. includePreview는 합성 연습에서만 전후 PNG를 반환한다.",
  signage_plan_new:
    "새 가로 간판 계획을 검증한다. form에는 업종, 상호와 실물 가로·세로(mm)가 필요하다. 비율 2.8~7, RGB와 시험 심볼을 쓴다. includePreview는 채팅에 직접 입력한 정보로만 만든 로컬 PNG를 반환한다. 아직 Illustrator 문서를 만들지 않는다.",
  signage_apply:
    "현재의 단일 ticket만 실행한다. 실제 변경은 Illustrator 내 사용자 확인 필수. 편집은 새 사본에만 한다. 응답 유실이나 오류 때 자동 재시도하지 않는다.",
  signage_clear: "미사용 계획과 선택 정보를 폐기한다. 열린 문서와 디스크의 결과물은 건드리지 않는다.",
};
type SelectionRef = { key: string; state: Snapshot; sha256: string; expires: number; practice: boolean };
type Pending = { ticket: string; work: Work; expires: number; practice: boolean; recheck?: () => void };
type Reply = Record<string, unknown> & { chatImages?: Buffer[] };
const url = (b: Buffer) => "data:image/png;base64," + b.toString("base64");
const ttl = 5 * 60 * 1000;
export class SignageSession {
  private ref?: SelectionRef;
  private pending?: Pending;
  private queue = new OperationQueue(1);
  constructor(
    private host: Host,
    private panel = false,
    private now = () => Date.now(),
    private memory?: MemorySession
  ) {}
  private clear() {
    this.ref = undefined;
    this.pending = undefined;
  }
  async learn(args: unknown) {
    if (!this.memory) throw new DeskError("이 대화에 학습 도구가 연결되지 않았습니다.");
    if (this.queue.size) throw new DeskError("다른 작업이 진행 중입니다.");
    return this.queue.run(async () => {
      const intent = args as { action?: unknown; decision?: unknown } | null;
      // The user's rejection is effective even if later analysis or writing the review fails.
      if (intent?.action === "review" && intent.decision === "reject") this.pending = undefined;
      const reply = await this.memory!.invoke(args);
      if (reply.stage === "suggestion") this.pending = undefined;
      return reply;
    });
  }
  async invoke(name: Tool, args: unknown): Promise<Reply> {
    if (!names.includes(name)) throw new DeskError("허용되지 않은 도구입니다.");
    if (this.queue.size) throw new DeskError("다른 Illustrator 작업이 진행 중입니다.");
    return this.queue.run(async () => {
      if (this.ref && this.now() > this.ref.expires) this.ref = undefined;
      if (this.pending && this.now() > this.pending.expires) this.pending = undefined;
      switch (name) {
        case "signage_status": {
          empty.parse(args);
          return { ...(await this.host.status()), autoLaunch: false, privatePanel: this.panel };
        }
        case "signage_clear":
          empty.parse(args);
          this.clear();
          this.memory?.clear();
          return { cleared: true };
        case "signage_selection": {
          this.clear();
          this.memory?.clear();
          const { practice } = inputs.signage_selection.parse(args);
          const sample = practice ? training() : undefined;
          const input = sample ? { state: sample.state, sha256: "" } : await this.host.inspect(this.panel);
          if (!input) return { cancelled: true };
          const key = randomUUID();
          this.ref = { key, ...input, practice, expires: this.now() + ttl };
          if (!practice) this.memory?.selected(input.state);
          return {
            selection: key,
            practice,
            details: describe(input.state, this.panel),
            ...(sample && this.panel ? { image: url(sample.image) } : {}),
          };
        }
        case "signage_plan_edit": {
          this.pending = undefined;
          const spec = (this.memory ? learningInputs : inputs).signage_plan_edit.parse(args),
            ref = this.ref;
          if (!ref || ref.key !== spec.selection) throw problem("stale");
          if (spec.includePreview && !ref.practice)
            throw new DeskError("실제 선택의 이미지는 채팅에 보내지 않아요. Illustrator에서 확인해 주세요.");
          const code = "memoryCode" in spec ? (spec.memoryCode as number | undefined) : undefined;
          if ([spec.prompt, spec.edits, code].filter(Boolean).length !== 1 || (ref.practice && code !== undefined))
            throw new DeskError("한글 요청이나 수정 값 중 한 가지만 지정해 주세요.");
          const selection = describe(ref.state, this.panel);
          const proposal = code ? this.memory!.editSuggestion(code, ref.state) : undefined;
          const edits = spec.prompt
            ? localEdits(selection, spec.prompt)
            : checkEdits(selection, proposal ? [proposal.edit] : spec.edits);
          this.memory?.clear();
          const actions = edits.map((e) =>
            describeEdit(e, selection.items.find((i) => i.key === e.key)!, !this.panel)
          );
          const demo = ref.practice ? training(edits) : undefined;
          const ticket = randomUUID();
          this.pending = {
            ticket,
            practice: ref.practice,
            recheck: proposal?.recheck,
            expires: ref.expires,
            work: { operation: "copy", state: ref.state, edits, sha256: ref.sha256 },
          };
          return {
            ticket,
            actions,
            operation: "copy",
            practice: ref.practice,
            needsIllustrator: !ref.practice,
            ...(demo && !this.panel && spec.includePreview
              ? { previewSource: "local-practice-before-after", chatImages: [demo.before, demo.image] }
              : {}),
            ...(demo && this.panel ? { image: url(demo.image) } : {}),
          };
        }
        case "signage_plan_new": {
          this.clear();
          const input = (this.memory ? learningInputs : inputs).signage_plan_new.safeParse(args);
          if (!input.success) {
            this.memory?.clear();
            throw input.error;
          }
          const spec = input.data;
          const code = "memoryCode" in spec ? (spec.memoryCode as number | undefined) : undefined;
          const proposal = code ? this.memory!.draftProposal(code, spec.form, spec.version) : undefined;
          let draft;
          try {
            draft = proposal?.draft ?? buildDraft(asBrief(spec.form), spec.version);
          } catch (e) {
            this.memory?.clear();
            throw e;
          }
          const { brief, plan } = draft,
            dims = dimensions(brief);
          const ticket = randomUUID();
          const image = this.panel || spec.includePreview ? draft.preview() : undefined;
          this.memory?.drafted(draft, !!proposal);
          this.pending = {
            ticket,
            practice: false,
            recheck: proposal?.recheck,
            expires: this.now() + ttl,
            work: { operation: "create", brief, plan, version: spec.version },
          };
          const actions = [
            brief.productionWidthMm + " × " + brief.productionHeightMm + " mm  ·  1/" + dims.enlargement,
            "새 RGB 문서  ·  " + (spec.version === "v001" ? "초안" : "수정안") + "  ·  편집 가능한 문자와 벡터",
            ...(proposal?.actions ?? []),
          ];
          return {
            ticket,
            actions,
            operation: "create",
            practice: false,
            needsIllustrator: true,
            ...(!this.panel && image ? { previewSource: "local-brief", chatImages: [image] } : {}),
            ...(this.panel && image ? { image: url(image) } : {}),
          };
        }
        case "signage_apply": {
          const p = this.pending;
          this.clear(); // Consume before the first asynchronous operation, even on failure/cancel.
          this.memory?.clear();
          const { ticket } = inputs.signage_apply.parse(args);
          if (!p || p.ticket !== ticket || p.expires < this.now()) throw problem("stale");
          if (p.practice) {
            if (p.work.operation !== "copy") throw problem("stale");
            const result = training(p.work.edits);
            return {
              operation: "practice",
              practice: true,
              illustrator: false,
              filesCreated: 0,
              ...(this.panel ? { images: [url(result.before), url(result.image)] } : {}),
            };
          }
          p.recheck?.();
          const done = await this.host.perform(p.work);
          if (!done) return { cancelled: true };
          if (p.work.operation === "copy") this.memory?.copied(p.work, done, !!p.recheck);
          return {
            operation: p.work.operation,
            practice: false,
            illustrator: true,
            approvedForProduction: false,
            originalOpen: true,
            editableCopy: true,
            ...(this.panel
              ? {
                  file: done.file,
                  folder: done.folderId,
                  images: done.before ? [url(done.before), url(done.after)] : [url(done.after)],
                }
              : {}),
          };
        }
      }
    });
  }
}
