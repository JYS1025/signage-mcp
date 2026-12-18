import { randomInt } from "node:crypto";
import { lstatSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { identify, parseCommand, type Request } from "./protocol.js";
import { hash, readLocal, safeDir } from "../checkpoint.js";
import { DeskError } from "../errors.js";
import { fieldValues, type Fields } from "../form.js";
import type { Saved } from "../illustrator/adapter.js";
import type { Draft } from "../illustrator/draft.js";
import { describe, describeEdit, type Snapshot, type Edit } from "../illustrator/selection.js";
import { checkMetric, metricNames } from "../catalog/lab.js";
import { verifyGuide } from "./guide.js";
import { Journal, stale, type History, type Lesson, type Profile } from "./journal.js";
import {
  captions,
  changesText,
  description,
  evidenceKey,
  personal,
  recall,
  scopeName,
  visualComparison,
  type Query,
} from "./preferences.js";
import {
  acceptable,
  changedPixels,
  differences,
  editProposal,
  incidental,
  readCopy,
  readDraft,
  revisedDraft,
  selectionContext,
  type Copy,
  type RoleInput,
} from "./revision.js";
import type { Vision } from "./vision.js";
import { describeTrait } from "./visual-study.js";
import { pairDelta } from "./ranker.js";

const expired = () =>
  new DeskError(
    "이 대화에서 확인할 최근 작업이 없거나 5분이 지났습니다. 연습, 취소, 실패한 작업은 기록할 수 없습니다."
  );
const ttl = 300000;
type Current = (
  | { type: "draft"; draft: Draft; prior?: Draft; assisted: boolean }
  | { type: "selection"; state: Snapshot }
  | { type: "copy"; work: Copy; done: Saved; assisted: boolean }
) & { expires: number };
type Next =
  | { type: "remember"; lesson: Omit<Lesson, "job">; name: string }
  | { type: "withdraw"; rows: number[] }
  | { type: "plan"; draft: Draft; guide?: Profile; actions: string[]; recheck: () => void }
  | { type: "edit"; edit: Edit; state: Snapshot; recheck: () => void };
type Pending = {
  next: Next;
  expires: number;
  attempts: number;
  head: string;
  code: number;
  area: string;
  files: Map<string, string>;
};

function verifyFiles(p: Pending) {
  const dir = safeDir(p.area);
  if (
    dir !== p.area ||
    readdirSync(dir).filter((n) => ![".DS_Store", "Thumbs.db", "desktop.ini"].includes(n)).length !== p.files.size
  )
    throw stale();
  for (const [name, digest] of p.files) {
    const file = join(dir, name);
    if (lstatSync(file).nlink !== 1 || hash(readLocal(file)) !== digest) throw stale();
  }
}
function guideFor(root: string, view: History, q: Query, folder?: string) {
  if (!folder) return;
  const guide = view.live.find(({ value: v }) => v.type === "guide" && v.folder === folder)?.value;
  if (
    guide?.type !== "guide" ||
    guide.category !== q.category ||
    guide.kind !== q.kind ||
    q.ratio < guide.min - 0.005 ||
    q.ratio > guide.max + 0.005
  )
    throw new DeskError(
      "‘검토-’로 시작하는 폴더 이름 전체와 저장한 업종·종류·가로세로 비율 범위를 확인해 주세요."
    );
  verifyGuide(root, guide);
  return guide;
}

// No access to arbitrary paths. Only short-lived captures from the same SignageSession can be compared.
// All generated reports and one-use numbers stay beside the installation, outside the chat workspace.
export class MemorySession {
  private current?: Current;
  private pending?: Pending;
  private readonly journal: Journal;
  private timer?: NodeJS.Timeout;
  private previousCode = 0;
  constructor(
    private readonly root: string,
    private readonly model: Vision,
    private readonly now = () => Date.now()
  ) {
    this.journal = new Journal(root);
  }
  private tick() {
    if (this.timer) clearTimeout(this.timer);
    const next = Math.min(this.current?.expires ?? Infinity, this.pending?.expires ?? Infinity);
    if (!Number.isFinite(next)) return;
    this.timer = setTimeout(() => this.expire(), Math.max(1, next - this.now() + 1));
    this.timer.unref();
  }
  private expire() {
    if (this.current && this.now() >= this.current.expires) this.current = undefined;
    if (this.pending && this.now() >= this.pending.expires) this.pending = undefined;
    this.tick();
  }
  clear() {
    this.current = undefined;
    this.pending = undefined;
    this.tick();
  }
  selected(state: Snapshot) {
    this.clear();
    this.current = { type: "selection", state, expires: this.now() + ttl };
    this.tick();
  }
  drafted(draft: Draft, assisted = false) {
    this.expire();
    const last = this.current;
    this.clear();
    if (draft.version === "v002") {
      this.current = {
        type: "draft",
        draft,
        assisted,
        prior: last?.type === "draft" ? last.draft : undefined,
        expires: this.now() + ttl,
      };
      this.tick();
    }
  }
  copied(work: Copy, done: Saved, assisted = false) {
    this.clear();
    if (done.before && done.edited) {
      this.current = { type: "copy", work, done, assisted, expires: this.now() + ttl };
      this.tick();
    }
  }
  private take<T extends Next["type"]>(type: T, code: number) {
    this.expire();
    const p = this.pending;
    if (!p || p.next.type !== type) throw expired();
    if (code !== p.code) {
      if (++p.attempts >= 3) {
        this.clear();
        throw new DeskError("번호가 세 번 달라 검토를 취소했습니다.");
      }
      throw new DeskError("번호가 다릅니다. 추측하지 말고 사용자에게 표에서 직접 확인해 달라고 하세요.");
    }
    this.pending = undefined;
    this.tick();
    try {
      verifyFiles(p);
      if (this.journal.read().head !== p.head) throw stale();
      if (p.next.type === "plan" && p.next.guide) verifyGuide(this.root, p.next.guide);
      return { next: p.next as Extract<Next, { type: T }>, head: p.head };
    } catch {
      throw stale();
    }
  }
  draftProposal(code: number, form: Fields, version: string) {
    const { next } = this.take("plan", code);
    if (
      this.current?.type !== "draft" ||
      version !== "v002" ||
      JSON.stringify(fieldValues(this.current.draft.brief)) !== JSON.stringify(form)
    )
      throw expired();
    return next;
  }
  editSuggestion(code: number, state: Snapshot) {
    const { next } = this.take("edit", code);
    if (this.current?.type !== "selection" || state !== next.state || this.current.state !== state)
      throw expired();
    return next;
  }
  private safeguard(history: History, query: Query, guide?: Profile) {
    const expected = evidenceKey(history, query, guide?.folder);
    return () => {
      try {
        if (evidenceKey(this.journal.read(), query, guide?.folder) !== expected) throw stale();
        if (guide) verifyGuide(this.root, guide);
      } catch {
        throw stale();
      }
    };
  }
  private report(
    history: History,
    stage: "review" | "history" | "suggestion" | "held",
    lines: string[],
    next?: Next,
    images?: Buffer[]
  ) {
    const id = "학습-" + randomInt(1000, 10000) + "-" + randomInt(1000, 10000);
    const file = { review: "기록표.txt", history: "이력.txt", suggestion: "추천.txt", held: "추천.txt" }[stage];
    if (history.head !== this.journal.read().head) throw stale();
    const folder = join(safeDir(this.root), id);
    mkdirSync(folder, { mode: 0o700 });
    const area = safeDir(folder),
      files = new Map<string, string>();
    const write = (name: string, data: Buffer) => {
      writeFileSync(join(area, name), data, { flag: "wx", mode: 0o600 });
      files.set(name, hash(data));
    };
    if (images) for (const [index, img] of images.entries()) write(index === 0 ? "변경전.png" : "변경후.png", img);
    let code = randomInt(100000, 1000000);
    while (code === this.previousCode) code = randomInt(100000, 1000000);
    this.previousCode = code;
    if (next) {
      const label = next.type === "withdraw" ? "철회번호" : next.type === "remember" ? "기록번호" : "제안번호";
      lines.push(
        "",
        label + " " + code,
        "5분 이내 같은 대화에서 이 번호를 직접 알려 주세요. 번호는 한 번만 쓸 수 있습니다."
      );
    }
    lines.push("", "검토용 자료입니다. 원본과 Illustrator 문서는 바뀌지 않았습니다.", "");
    write(file, Buffer.from("\ufeff" + lines.join("\r\n")));
    if (next) {
      this.pending = { next, expires: this.now() + ttl, code, area, files, attempts: 0, head: history.head };
      this.tick();
    }
    const message = {
      review: "기록표.txt에서 변경 전후와 사유를 확인하세요. 기록하려면 직접 읽은 기록번호를 알려 주세요.",
      history: "이력.txt를 열어 보세요. 철회하려면 철회번호와 해당 행 번호를 알려 주세요.",
      suggestion:
        "추천.txt를 확인하세요. 제안한 변경안을 만들려면 사용자가 직접 제안번호를 알려 주세요. 아직 적용되지 않았습니다.",
      held: "추천.txt에서 비교 결과와 보류 이유를 확인하세요. 변경안은 만들지 않았습니다.",
    }[stage];
    return { stage, folder: id, message: "References 아래 해당 폴더의 " + message, applied: false };
  }
  async invoke(input: unknown) {
    const cmd = parseCommand(input);
    this.expire();
    try {
      if (cmd.action === "cancel") {
        this.clear();
        return { stage: "cancelled", message: "학습 검토를 취소했습니다. 디스크의 기존 자료는 보존합니다." };
      }
      if (cmd.action === "remember") {
        const { head, next } = this.take("remember", cmd.code);
        this.journal.append(head, (h) => ({ ...next.lesson, job: h.identify(next.name) }));
        this.clear();
        return {
          stage: "remembered",
          applied: false,
          message: "이 컴퓨터에 수정 경험을 기록했습니다. 새 작업에서 직접 비교를 요청할 때만 참고합니다.",
        };
      }
      if (cmd.action === "withdraw") {
        const { head, next } = this.take("withdraw", cmd.code);
        if (!next.rows.includes(cmd.row)) throw stale();
        this.journal.append(head, () => ({ type: "withdraw", row: cmd.row }));
        this.clear();
        return {
          stage: "withdrawn",
          message: "해당 항목을 다음 제안에서 제외했습니다. 이전 기록과 검토 파일은 보존합니다.",
        };
      }
      if (this.pending) throw new DeskError("진행 중인 학습 표를 확인하거나 먼저 학습 검토를 취소해 주세요.");
      const history = this.journal.read();
      if (cmd.action === "history") {
        if (!history.live.length) return { stage: "empty", message: "현재 참고할 학습 기록이 없습니다." };
        const lines = [
          "참고 중인 학습 기록",
          "",
          "철회할 행만 고르세요. 이전 평가를 철회해도 그보다 오래된 평가는 되살아나지 않습니다.",
          "",
        ];
        for (const { row, time, value } of history.live)
          lines.push(`${row}행    ${new Date(time).toISOString().slice(0, 10)} (UTC)    ${description(value)}`);
        return this.report(history, "history", lines, { type: "withdraw", rows: history.live.map((x) => x.row) });
      }
      const target = identify(cmd);
      if (cmd.action === "review") return await this.review(history, cmd, target);
      return await this.suggest(history, cmd, target);
    } catch (e) {
      if (e instanceof DeskError) throw e;
      throw new DeskError(
        "학습을 마치지 못했습니다. 로컬 기록과 렌더링 상태를 확인하세요. 자동으로 다시 시도하지 마세요."
      );
    }
  }
  private async review(history: History, request: Extract<Request, { action: "review" }>, target?: RoleInput) {
    const current = this.current;
    if (!current) throw expired();
    if (request.preferred && (target || (request.preferred === "after") !== (request.decision === "accept")))
      throw new DeskError("채팅 시안에서 직접 알려 준 선호와 채택·반려가 일치하는지 확인해 주세요.");
    let rated: Lesson["pair"];
    let pair, images: Buffer[] | undefined;
    if (current.type === "draft" && current.prior && !target) {
      const changes = differences(current.prior, current.draft);
      const before = await readDraft(this.model, current.prior),
        after = await readDraft(this.model, current.draft);
      changedPixels(before.image, after.image);
      if (request.preferred && !current.assisted && !personal(request.reason))
        rated = { version: 1, preferred: request.preferred, delta: pairDelta(before, after) };
      pair = {
        view: before.view,
        from: before.reading,
        to: after.reading,
        changes,
        category: current.draft.brief.category,
      };
      if (request.localPreview) images = [before.image, after.image];
    } else if (current.type === "copy" && target) {
      pair = { ...(await readCopy(this.model, current.work, current.done, target)), category: request.category! };
    } else throw expired();
    if (current !== this.current || this.now() >= current.expires) throw expired();
    const {
      view: { name, ...view },
      from,
      to,
      changes,
      category,
    } = pair;
    const lesson: Omit<Lesson, "job"> = {
      type: "lesson",
      ...view,
      category,
      kind: request.kind,
      changes,
      decision: request.decision,
      reason: request.reason,
      prior: from.traits,
      next: to.traits,
      tone: from.tone,
      assisted: current.assisted,
      ...(rated ? { pair: rated } : {}),
    };
    const full: Lesson = { ...lesson, job: history.identify(name) };
    const replaces = history.live.some(
      ({ value: l }) =>
        l.type === "lesson" &&
        l.job === full.job &&
        l.kind === full.kind &&
        l.category === full.category &&
        l.source === full.source
    );
    return this.report(
      history,
      "review",
      [
        current.type === "copy" ? "Illustrator 사본    |    수정 전후" : "채팅 시안    |    로컬 렌더링 전후",
        "",
        description(full),
        `이 판단을 기록하면 이력표 ${history.size + 1}행에서 확인할 수 있습니다.`,
        "",
        ...(current.type === "draft" ? incidental(current.prior!, current.draft) : []),
        ...captions(from.traits, to.traits),
        "",
        "시각 항목은 이미지와 문장을 비교한 추정입니다. 채택과 반려는 직접 알려 주신 판단입니다.",
        ...(rated
          ? ["직접 비교한 선호와 크기·여백·시각 특성의 차이를 다음 시안의 후보 순서 학습에 사용합니다."]
          : []),
        ...(replaces ? ["같은 상호의 이전 판단을 교체합니다. 근거 수는 늘지 않습니다."] : []),
        personal(lesson.reason)
          ? "이번 의뢰에 한정하고 다른 주문의 추천 근거에서 제외합니다."
          : lesson.decision === "reject"
            ? "유사한 상황에서 같은 방향의 추천을 보류합니다. 반대 방향을 선호한다고 간주하지 않습니다."
            : lesson.assisted
              ? "이전에 제안한 수정입니다. 새 지지 사례로 다시 세지 않습니다."
              : "비슷한 작업에서 직접 채택한 독립 근거로 검토합니다.",
        "기록에는 상호 대신 설치별 식별값, 업종·종류, 비율, 시각 항목, 수정 수치, 비교값과 판단을 남깁니다.",
      ],
      { type: "remember", name, lesson },
      images
    );
  }
  private async suggest(history: History, request: Extract<Request, { action: "suggest" }>, target?: RoleInput) {
    const current = this.current;
    if (!current) throw expired();
    let q: Query, original;
    if (current.type === "draft" && !target) {
      original = await readDraft(this.model, current.draft);
      const f = fieldValues(current.draft.brief);
      q = {
        ...original.view,
        kind: request.kind,
        category: f.category,
        traits: original.reading.traits,
        tone: original.reading.tone,
        current: { namePercent: f.namePercent, logoPercent: f.logoPercent, tracking: current.draft.tracking },
      };
    } else if (current.type === "selection" && target) {
      q = { ...selectionContext(current.state, target).view, category: request.category!, kind: request.kind };
    } else throw expired();
    const guide = guideFor(this.root, history, q, request.guide);
    const measured = guide?.metrics.map((m) => checkMetric(original!.reading.observation, m)) ?? [];
    const vote = recall(history, q);
    const lines = [
      scopeName(q) + (guide ? "    |    내 디자인 스킬과 시안 비교" : "    |    다음 수정 검토"),
      "",
      target
        ? "현재 선택의 구조와 역할로 비교했습니다. 실제 수정 후 그림과 글자 경계를 다시 확인하세요."
        : guide
          ? "저장한 항목과 현재 시안을 비교했습니다. 차이가 있어도 읽기 좋고 의도에 맞으면 그대로 두세요."
          : "현재 시안과 비슷한 작업에서 직접 채택하거나 반려한 수정이 있는지 확인했습니다.",
      ...(guide
        ? [
            "",
            guide.folder + "    직접 고른 항목",
            ...measured.map((m) => m.line),
            ...visualComparison(guide, q.traits!),
            "",
            "수정 경험을 바탕으로 한 변경 제안",
            ...(!vote.options.length ? ["아래 이유로 변경 제안만 보류합니다. 위의 스킬 비교는 끝났습니다."] : []),
          ]
        : []),
      "",
      `참고할 채택 ${vote.eligible}건    같은 방향 ${vote.support}건    반려로 보류 ${vote.vetoes}건`,
      ...(vote.rows.length ? ["근거 행    " + vote.rows.join(", ")] : []),
      vote.why,
    ];
    let next: Next | undefined, images: Buffer[] | undefined;
    const ranked: Array<{ draft: Draft; actions: string[]; details: string[]; image: Buffer; score: number }> = [];
    for (const candidate of vote.options) {
      try {
        if (current.type === "draft" && original) {
          const draft = revisedDraft(current.draft, candidate);
          const updated = await readDraft(this.model, draft);
          changedPixels(original.image, updated.image);
          const actions = [...changesText(candidate), ...incidental(current.draft, draft)];
          if (!acceptable(original.report, updated.report)) {
            lines.push("제외    " + actions.join(", ") + "    축소 가독성 또는 여백 검사 미통과");
            continue;
          }
          const newMeasures = guide?.metrics.map((m) => checkMetric(updated.reading.observation, m)) ?? [];
          const worsened = newMeasures.find((m, i) => measured[i]?.ok === true && m.ok !== true);
          if (worsened) {
            lines.push(
              "제외    " + actions.join(", ") + "    " + metricNames[worsened.key] + " 기준을 유지하지 못함"
            );
            continue;
          }
          const conflict = guide?.rules.find((r) => {
            const before = original!.reading.traits[r.key],
              now = updated.reading.traits[r.key];
            return now !== r.target && (before === r.target || now !== null);
          });
          if (conflict) {
            lines.push(
              "제외    " +
                actions.join(", ") +
                "    " +
                describeTrait(conflict) +
                (updated.reading.traits[conflict.key] === null ? " 여부를 확인하지 못함" : " 항목과 다름")
            );
            continue;
          }
          const details = [
            ...newMeasures.map((m) => "제안 후    " + metricNames[m.key] + "    " + m.text),
            "",
            ...captions(original.reading.traits, updated.reading.traits),
            `160px 상호 높이    ${original.report.geometry.thumbnailNamePx}px → ${updated.report.geometry.thumbnailNamePx}px`,
            "네 크기에서 로컬 렌더링을 검사했습니다. 실제 서체와 Illustrator 결과는 따로 확인하세요.",
          ];
          const score = vote.ranker?.score(pairDelta(original, updated)) ?? 0;
          ranked.push({ draft, actions, details, image: updated.image, score });
          if (vote.ranker) continue;
        } else if (current.type === "selection" && target) {
          const edit = editProposal(current.state, target, candidate);
          lines.push(
            "",
            describeEdit(edit, describe(current.state, false).items.find((i) => i.key === edit.key)!, true),
            "현재 문서의 작업 단위로 환산했습니다. 실제 글자 경계와 다른 객체와의 간격을 확인하세요."
          );
          next = { type: "edit", edit, state: current.state, recheck: this.safeguard(history, q) };
        }
      } catch (e) {
        lines.push(e instanceof DeskError ? e.message : "시안이나 선택 범위를 검증할 수 없어 제안을 보류합니다.");
      }
      break;
    }
    if (ranked.length && original) {
      const best = ranked.sort((a, b) => b.score - a.score)[0]!;
      if (vote.ranker) {
        const { count, hits } = vote.ranker;
        lines.push(
          "",
          `직접 비교한 상호 ${count}곳    한 곳씩 빼고 선호 방향을 맞힌 수 ${hits}/${count}`,
          `검사 통과 ${ranked.length}안 중 이전 선호와 가까운 안부터 봤습니다. 실제 품질을 나타내는 점수는 아닙니다.`
        );
      }
      if (vote.ranker && best.score <= 1e-6) lines.push("현재 안보다 선호할 근거가 약해 변경안을 보류합니다.");
      else {
        lines.push("", ...best.actions, ...best.details);
        if (request.localPreview) images = [original.image, best.image];
        next = {
          type: "plan",
          draft: best.draft,
          guide,
          actions: best.actions,
          recheck: this.safeguard(history, q, guide),
        };
      }
    }
    if (current !== this.current || this.now() >= current.expires) throw expired();
    return this.report(history, next ? "suggestion" : "held", lines, next, images);
  }
}
