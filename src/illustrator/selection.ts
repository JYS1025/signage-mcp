import { z } from "zod";
import { DeskError } from "../errors.js";

const size = z.number().finite().min(0.001).max(200000);
const point = z.number().finite().min(-200000).max(200000);
export const bounds = z.object({ x: point, y: point, width: size, height: size }).strict();
export const lettering = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .regex(/^[가-힣a-zA-Z0-9 ()·.&!+\-,'/]+$/);
export const letter = z.enum(["A", "B", "C", "D"]);
export const selectedItem = z
  .object({
    uuid: z
      .string()
      .min(1)
      .max(128)
      .regex(/^[a-zA-Z0-9{}:-]+$/),
    kind: z.enum(["TextFrame", "GroupItem", "PathItem", "CompoundPathItem"]),
    label: z.string().max(128),
    layer: z.string().max(256),
    bounds,
    text: z
      .object({
        value: z.string().min(1).max(80),
        font: z.string().min(1).max(160),
        size: z.number().finite().min(1).max(1296),
        tracking: z.number().int().min(-1000).max(10000),
      })
      .strict()
      .optional(),
  })
  .strict();
export const snapshot = z
  .object({
    path: z.string().min(1).max(4096),
    name: z.string().min(1).max(512),
    bytes: z
      .number()
      .int()
      .positive()
      .max(256 * 1024 ** 2),
    modified: z.number().int().positive(),
    count: z.number().int().positive(),
    layers: z.number().int().positive(),
    objects: z.number().int().positive().max(5000),
    artboard: z.number().int().nonnegative(),
    boards: z.number().int().positive(),
    width: size,
    height: size,
    mode: z.enum(["RGB", "CMYK"]),
    version: z.string().max(50),
    selected: z.array(selectedItem).min(1).max(4),
  })
  .strict()
  .superRefine((s, c) => {
    const ids = new Set(s.selected.map((i) => i.uuid));
    if (
      ids.size !== s.selected.length ||
      s.selected.length > s.objects ||
      s.artboard >= s.boards ||
      s.selected.some((i) => !!i.text !== (i.kind === "TextFrame") || !inside(s, i.bounds))
    )
      c.addIssue({ code: "custom", message: "선택 범위 오류" });
  });
export type Snapshot = z.infer<typeof snapshot>;
type Item = z.infer<typeof selectedItem>;
type Box = z.infer<typeof bounds>;
export function inside(s: Pick<Snapshot, "width" | "height">, b: Box) {
  return b.x >= -0.05 && b.y >= -0.05 && b.x + b.width <= s.width + 0.05 && b.y + b.height <= s.height + 0.05;
}
export const round = (n: number) => Math.round(n * 1000) / 1000;
export const ptPerMm = 72 / 25.4;
export const role = (i: Item): "text" | "vector" | "phone" =>
  i.kind !== "TextFrame"
    ? "vector"
    : /^(?:\+82[- .]?)?0?\d{1,3}[- .]?\d{3,4}[- .]?\d{4}$/.test(i.text!.value.trim())
      ? "phone"
      : "text";
export function describe(s: Snapshot, local: boolean) {
  return {
    widthPt: s.width,
    heightPt: s.height,
    mode: s.mode,
    artboard: s.artboard + 1,
    ...(local ? { name: s.name, version: s.version, boards: s.boards, objects: s.objects } : {}),
    items: s.selected.map((i, index) => ({
      key: letter.options[index]!,
      role: role(i),
      bounds: i.bounds,
      ...(i.text ? { fontSize: i.text.size, tracking: i.text.tracking, characters: i.text.value.length } : {}),
      ...(local ? { label: i.text?.value || i.label, layer: i.layer, font: i.text?.font } : {}),
    })),
  };
}
export type Selection = ReturnType<typeof describe>;
const offset = z.number().finite().min(-500).max(500).multipleOf(0.01);
export const adjustment = z
  .object({
    key: letter,
    scale: z.number().int().min(75).max(125).optional(),
    dxMm: offset.optional(),
    dyMm: offset.optional(),
    align: z.enum(["centerX", "centerY", "center"]).optional(),
    tracking: z.number().int().min(-100).max(100).optional(),
    replace: lettering.optional(),
  })
  .strict();
export const changes = z.array(adjustment).min(1).max(4);
export type Edit = z.infer<typeof adjustment>;
export const prompt = z.string().trim().min(1).max(400);
const reason = () =>
  new DeskError("수정 대상을 특정하지 못했어요. 한 개만 선택하거나 ‘A를 5% 키워 줘’처럼 대상을 지정해 주세요.");
const unsupported = () =>
  new DeskError(
    "요청을 정확히 해석하지 못했어요. ‘5% 키워 줘’, ‘자간 10 줄여 줘’, ‘오른쪽 2mm’처럼 한 가지씩 적거나 AI 해석을 이용해 주세요."
  );
const captions = { text: "문자", vector: "벡터", phone: "전화번호" };
export function describeEdit(e: Edit, i: Selection["items"][number], hidden = false) {
  const pieces: string[] = [];
  if (e.replace) pieces.push(hidden ? "문구 교체" : "‘" + e.replace + "’로 교체");
  if (e.scale && e.scale !== 100) pieces.push("크기 " + e.scale + "%");
  if (e.tracking) pieces.push("자간 " + i.tracking + " → " + (i.tracking! + e.tracking));
  if (e.align)
    pieces.push({ centerX: "가로 중앙 정렬", centerY: "세로 중앙 정렬", center: "아트보드 중앙 정렬" }[e.align]);
  if (e.dxMm) pieces.push((e.dxMm > 0 ? "오른쪽 " : "왼쪽 ") + Math.abs(e.dxMm) + " mm");
  if (e.dyMm) pieces.push((e.dyMm > 0 ? "아래로 " : "위로 ") + Math.abs(e.dyMm) + " mm");
  return i.key + " · " + captions[i.role] + "   " + pieces.join(" / ");
}
export function checkEdits(s: Selection, input: unknown) {
  const parsed = changes.safeParse(input);
  if (!parsed.success)
    throw new DeskError("크기는 75~125%, 이동은 작업 문서 기준 ±500 mm, 자간 변화는 ±100 이내로 지정해 주세요.");
  const edits = parsed.data;
  if (new Set(edits.map((e) => e.key)).size !== edits.length) throw reason();
  for (const e of edits) {
    const i = s.items.find((x) => x.key === e.key);
    if (!i) throw reason();
    if (!e.replace && (!e.scale || e.scale === 100) && !e.dxMm && !e.dyMm && !e.align && !e.tracking)
      throw new DeskError("바뀌는 값이 없어요.");
    if (e.align && (e.dxMm || e.dyMm)) throw new DeskError("정렬과 이동을 따로 요청해 주세요.");
    if (i.role === "vector" && (e.replace || e.tracking))
      throw new DeskError("벡터의 문구나 자간은 바꿀 수 없어요. 편집 가능한 문자를 선택해 주세요.");
    if (e.replace && i.role === "phone" && !/^0\d{1,2}-\d{3,4}-\d{4}$/.test(e.replace))
      throw new DeskError("전화번호는 02-0000-0000처럼 정확하게 입력해 주세요.");
    if (i.fontSize && ((i.fontSize * (e.scale ?? 100)) / 100 > 1296 || (i.fontSize * (e.scale ?? 100)) / 100 < 1))
      throw new DeskError("글자 크기가 Illustrator 작업 범위를 벗어납니다.");
    if (e.tracking && Math.abs(i.tracking! + e.tracking) > 500)
      throw new DeskError("변경 후 자간이 ±500 범위를 벗어납니다.");
  }
  return edits;
}
function target(s: Selection, hint: string | undefined) {
  const list =
    hint && /^[A-D]$/i.test(hint)
      ? s.items.filter((i) => i.key === hint.toUpperCase())
      : !hint || hint === "선택" || hint === "선택한객체"
        ? s.items
        : s.items.filter((i) =>
            /로고|심볼|도형|벡터/.test(hint)
              ? i.role === "vector"
              : /번호|연락처/.test(hint)
                ? i.role === "phone"
                : i.role === "text"
          );
  if (list.length !== 1) throw reason();
  return list[0]!.key;
}
// A deliberately small grammar. No implicit fallback to the cloud and no skipping unknown clauses.
export function localEdits(s: Selection, raw: unknown): Edit[] {
  const line = prompt.parse(raw).normalize("NFC").trim();
  const replace =
    /^(?:([A-D]|상호명?|문구|문자|전화번호|연락처)\s*[을를는은]?\s*)?["“‘']([^"”’']+)["”’']\s*(?:으?로)?\s*(?:교체|바꿔|변경)(?:해)?\s*(?:줘|주세요)?[.!]?$/i.exec(
      line
    );
  if (replace) return checkEdits(s, [{ key: target(s, replace[1]), replace: replace[2] }]);
  // Keep verbs on both sides when joining requests with '-고'.
  const clauses = line
    .replace(/\s+/g, "")
    .replace(/[.!]$/, "")
    .replace(/키우고/g, "키워,")
    .replace(/줄이고/g, "줄여,")
    .replace(/늘리고/g, "늘려,")
    .replace(/옮기고/g, "옮겨,")
    .replace(/(크게|작게)하고/g, "$1,")
    .split(/,|。|\.(?!\d)/);
  if (!clauses.length || clauses.length > 6) throw unsupported();
  const actions = new Map<string, Edit>();
  for (let t of clauses) {
    const m =
      /^(?:왼쪽|오른쪽)?(선택한객체|선택|상호명?|글자(?!간격)|문구|문자|글씨|전화번호|연락처|로고|심볼|도형|벡터|[A-D])(?:을|를|은|는|만)?/i.exec(
        t
      );
    const key = target(s, m?.[1]);
    t = t
      .slice(m?.[0].length ?? 0)
      .replace(/(?:해|시켜)?(?:줘|주세요)$/, "")
      .replace(/^(?:조금|좀|살짝)?(?:더)?/, "");
    const e: Edit = actions.get(key) ?? { key };
    const track =
      /^(?:글자간격|자간)(?:을|은|만)?(?:조금|좀|살짝)?(?:더)?(\d+)?(?:만큼)?(넓혀|늘려|줄여|좁혀|넓게|좁게)$/.exec(
        t
      );
    const zoom = /^(?:(\d+)(?:%|퍼센트)(만큼|정도|로)?)?(크게|키워|늘려|확대|작게|줄여|축소|줄여서|변경)$/.exec(t);
    t = t.replace(/^(왼쪽|오른쪽|위쪽?|아래쪽?)(?:으?로)?(?:이동|옮겨|밀어|움직여)$/, "$1으로1mm");
    const move =
      /^(왼쪽|오른쪽|좌측|우측|위쪽?|아래쪽?)(?:으?로)?(\d+(?:\.\d{1,2})?)(mm|밀리|밀리미터|cm|센티)(?:만큼)?(?:이동|옮겨|옮겨줘|밀어|움직여)?$/i.exec(
        t
      );
    const mid = /^(가로|세로|정)?(?:가운데|중앙)(?:으?로)?(?:정렬|맞춰|옮겨)?$/.exec(t);
    if (track && !e.tracking) e.tracking = Number(track[1] ?? 10) * (/줄여|좁/.test(track[2]!) ? -1 : 1);
    else if (zoom && !e.scale) {
      if (zoom[3] === "변경" && zoom[2] !== "로") throw unsupported();
      const value = Number(zoom[1] ?? 5);
      e.scale = zoom[2] === "로" ? value : 100 + (/작게|줄여|축소/.test(zoom[3]!) ? -value : value);
    } else if (move) {
      const dir = move[1]!,
        distance = round(Number(move[2]) * (/cm|센티/i.test(move[3]!) ? 10 : 1));
      const field = /위|아래/.test(dir) ? "dyMm" : "dxMm";
      if (e[field]) throw unsupported();
      e[field] = /왼|좌|위/.test(dir) ? -distance : distance;
    } else if (mid && !e.align) e.align = mid[1] === "가로" ? "centerX" : mid[1] === "세로" ? "centerY" : "center";
    else throw unsupported();
    actions.set(key, e);
  }
  return checkEdits(s, [...actions.values()]);
}
