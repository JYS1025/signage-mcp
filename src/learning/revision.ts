import { PNG } from "pngjs";
import { type z } from "zod";
import { DeskError } from "../errors.js";
import { business } from "../design.js";
import { round as ratioPrecision, titleStyle } from "../catalog/features.js";
import { asBrief, fieldValues, type Fields } from "../form.js";
import { evaluate, type Evaluation } from "../quality.js";
import { renderLocal } from "../render.js";
import {
  type Snapshot,
  role,
  ptPerMm,
  checkEdits,
  inside,
  describe,
  type Edit,
} from "../illustrator/selection.js";
import { type Work, type Saved, verifyEdit } from "../illustrator/adapter.js";
import { buildDraft, type Draft } from "../illustrator/draft.js";
import { type Change, type Lesson, type objectRole } from "./journal.js";
import { readDesign } from "./visual-study.js";
import type { Vision } from "./vision.js";

export type Copy = Extract<Work, { operation: "copy" }>;
export type RoleInput = { role: z.infer<typeof objectRole>; target: string; title: string };
export type Context = Pick<Lesson, "source" | "role" | "ratio" | "length" | "width" | "height"> & { name: string };
const matchError = () =>
  new DeskError(
    "같은 의뢰의 전후가 필요합니다. 상호, 연락처, 규격, 업종과 색을 유지하고 크기나 자간만 바꾼 두 수정안을 순서대로 확인해 주세요."
  );
const roleError = () =>
  new DeskError(
    "선택한 상호와 수정 대상의 번호·역할을 확인해 주세요. 문구 교체, 정렬이나 여러 객체를 함께 바꾼 편집은 학습하지 않습니다."
  );
const round = (v: number) => Math.round(v * 1000) / 1000;
function context(name: string, w: number, h: number, box: { width: number; height: number }) {
  const ratio = w / h;
  if (ratio < 2.8 || ratio > 7 || !/[\p{L}\p{N}]/u.test(name)) throw roleError();
  return {
    name,
    ratio: round(ratio),
    length: Array.from(name).length,
    width: round(box.width / w),
    height: round(box.height / h),
  };
}
const draftKeys = ["namePercent", "logoPercent", "tracking"] as const;
export function differences(before: Draft, after: Draft): Change[] {
  const prev = fieldValues(before.brief),
    next = fieldValues(after.brief);
  if (
    before.version !== "v002" ||
    after.version !== "v002" ||
    (Object.keys(prev) as (keyof Fields)[]).some((k) => !draftKeys.some((key) => key === k) && prev[k] !== next[k])
  )
    throw matchError();
  const changes: Change[] = [];
  for (const key of draftKeys) {
    // The automatic fit may switch tracking when only the mark changes. That
    // secondary effect is reported, never attributed to a user preference.
    if (key === "tracking" && next.tracking === null) {
      if (prev.tracking !== null) throw matchError();
      continue;
    }
    const from = prev[key] ?? before.tracking,
      to = next[key] ?? after.tracking;
    if (from !== to) changes.push({ key, from, to });
  }
  if (!changes.length) throw matchError();
  return changes;
}
export function incidental(before: Draft, after: Draft) {
  return after.brief.tracking === undefined && before.tracking !== after.tracking
    ? [`자동 맞춤으로 자간 ${before.tracking} → ${after.tracking} (선호 집계에서 제외)`]
    : [];
}

export async function readDraft(model: Vision, draft: Draft) {
  if (draft.version !== "v002") throw matchError();
  const { brief, plan } = draft;
  const { inspection, images } = renderLocal(plan);
  const report = evaluate(brief, plan, inspection, images);
  const title = inspection.items.find((i) => i.name === business)!;
  const box = title.bounds;
  const { widthPt: w, heightPt: h } = inspection;
  const image = images.get(1200)!;
  const reading = await readDesign(model, image, undefined, {
    title: [box.x / w, box.y / h, box.width / w, box.height / h],
    logo: "left",
  });
  if (title.fontSize) {
    const style = titleStyle.safeParse({
      source: "draft",
      font: title.font,
      typeRatio: ratioPrecision(title.fontSize / h),
      tracking: title.tracking,
    });
    if (style.success) reading.observation.item.observed.titleStyle = style.data;
  }
  const view: Context = { source: "draft", role: "draft", ...context(brief.businessName, w, h, box) };
  return { reading, view, image, report };
}
export type Analyzed = Awaited<ReturnType<typeof readDraft>>;
export function acceptable(before: Evaluation, after: Evaluation) {
  const a = before.observations[1]!,
    b = after.observations[1]!;
  const losesGap = (a.text.minimumBlankColumns ?? 0) >= 3 && (b.text.minimumBlankColumns ?? 0) < 3;
  return (
    !after.errors.length &&
    !losesGap &&
    b.imbalance <= Math.max(0.025, a.imbalance) &&
    after.geometry.thumbnailNamePx >= Math.max(9, Math.floor(before.geometry.thumbnailNamePx * 0.9))
  );
}
export function revisedDraft(draft: Draft, changes: Change[]) {
  const form = fieldValues(draft.brief);
  for (const { key, to } of changes) {
    if (key !== "tracking" && key !== "namePercent" && key !== "logoPercent") throw matchError();
    form[key] = to;
  }
  const result = buildDraft(asBrief(form), "v002");
  const diffs = differences(draft, result);
  if (diffs.length !== changes.length || changes.some((c) => !diffs.some((d) => c.key === d.key && d.to === c.to)))
    throw matchError();
  return result;
}

export function selectionContext(s: Snapshot, input: RoleInput) {
  const name = s.selected["ABCD".indexOf(input.title)],
    target = s.selected["ABCD".indexOf(input.target)];
  if (
    !name ||
    !target ||
    role(name) !== "text" ||
    (input.role === "name" && name !== target) ||
    (input.role === "logo" && role(target) !== "vector") ||
    (input.role === "phone" && role(target) !== "phone")
  )
    throw roleError();
  const view: Context = {
    source: "illustrator",
    role: input.role,
    ...context(name.text!.value, s.width, s.height, target.bounds),
  };
  return { name, target, view };
}
export async function readCopy(model: Vision, work: Copy, done: Saved, input: RoleInput) {
  const { state, edits } = work;
  const { name, view } = selectionContext(state, input);
  const edit = edits[0];
  if (
    edits.length !== 1 ||
    !edit ||
    edit.key !== input.target ||
    edit.align ||
    edit.replace ||
    !done.before ||
    !done.edited
  )
    throw roleError();
  verifyEdit(state, edits, done.edited);
  const next = done.edited[0]!;
  const changes: Change[] = [];
  if (edit.scale && edit.scale !== 100) changes.push({ key: "scale", from: 100, to: edit.scale });
  if (edit.tracking) changes.push({ key: "letterGap", from: 0, to: edit.tracking });
  for (const [key, mm, span] of [
    ["dx", edit.dxMm, state.width],
    ["dy", edit.dyMm, state.height],
  ] as const) {
    if (!mm) continue;
    const to = Math.round((10000 * mm * ptPerMm) / span);
    if (!to) throw roleError();
    changes.push({ key, from: 0, to });
  }
  if (!changes.length || changes.length > 3) throw roleError();
  changedPixels(done.before, done.after);
  const read = (image: Buffer, b: typeof name.bounds) =>
    readDesign(model, image, undefined, {
      title: [b.x / state.width, b.y / state.height, b.width / state.width, b.height / state.height],
    });
  const from = await read(done.before, name.bounds),
    to = await read(done.after, input.role === "name" ? next.bounds : name.bounds);
  return { view, from, to, changes };
}
export function changedPixels(before: Buffer, after: Buffer) {
  const a = PNG.sync.read(before),
    b = PNG.sync.read(after);
  if (a.width !== b.width || a.height !== b.height || a.data.equals(b.data))
    throw new DeskError("전후 그림이 같거나 규격이 달라 이번 경험을 기록하지 않았습니다.");
}
export function editProposal(state: Snapshot, role: RoleInput, changes: Change[]): Edit {
  const { target } = selectionContext(state, role);
  const edit: Edit = { key: role.target as Edit["key"] };
  for (const { key, to } of changes) {
    if (key === "scale") edit.scale = to;
    else if (key === "letterGap") edit.tracking = to;
    else if (key === "dx") edit.dxMm = Math.round((to * state.width) / (100 * ptPerMm)) / 100;
    else if (key === "dy") edit.dyMm = Math.round((to * state.height) / (100 * ptPerMm)) / 100;
    else throw roleError();
  }
  checkEdits(describe(state, false), [edit]);
  const b = target.bounds,
    scale = (edit.scale ?? 100) / 100,
    width = b.width * scale,
    height = b.height * scale;
  if (
    !inside(state, {
      x: b.x + (b.width - width) / 2 + (edit.dxMm ?? 0) * ptPerMm,
      y: b.y + (b.height - height) / 2 + (edit.dyMm ?? 0) * ptPerMm,
      width,
      height,
    })
  )
    throw roleError();
  return edit;
}
