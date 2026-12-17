import { join } from "node:path";
import { z } from "zod";
import { Catalog, attributes, dataURL, itemId } from "../catalog/catalog.js";
import { SkillShelf } from "../catalog/lab.js";
import { classify, digest, labels } from "../catalog/features.js";
import { decode } from "../catalog/decode.js";
import { enrich } from "../catalog/ocr.js";
import { BriefSchema } from "../brief.js";
import { DeskError } from "../errors.js";
import { hash, readLocal, safeDir } from "../checkpoint.js";
import { letter, round, checkEdits, type Selection } from "./selection.js";
import { runId } from "./adapter.js";

export const context = z.object({ key: letter, category: BriefSchema.shape.category }).strict();
export const source = context.extend({ id: z.union([itemId, digest]) }).strict();
export type Source = z.infer<typeof source>;
type Focus = z.infer<typeof context>;
function view(s: Selection, f: Focus) {
  const t = s.items.find((it) => it.key === f.key);
  if (!t || t.role !== "text") throw new DeskError("상호로 쓸 수 있는 문자 한 개를 지정해 주세요.");
  return {
    t,
    aspect: s.widthPt / s.heightPt,
    width: t.bounds.width / s.widthPt,
    height: t.bounds.height / s.heightPt,
  };
}
export function suggestCategory(s: Selection) {
  const t = s.items.filter((i) => i.role === "text");
  if (t.length !== 1) return "unknown";
  return classify(t[0]?.label ?? "").category;
}
function scale(w: number, h: number, tw?: number, th?: number) {
  let cost = Infinity,
    best = 100;
  for (let p = 75; p <= 125; p++) {
    const loss = (tw ? Math.abs((w * p) / 100 - tw) : 0) + (th ? Math.abs((h * p) / 100 - th) : 0);
    if (loss < cost - 1e-6 || (Math.abs(loss - cost) < 1e-6 && Math.abs(p - 100) < Math.abs(best - 100))) {
      cost = loss;
      best = p;
    }
  }
  return best;
}
// Existing documents do not declare a production scale or an RGB profile. Only a relative
// size proposal is made. No color changes, OCR text transfers or changes to the font family.
export function recommendations(c: Catalog, shelf: SkillShelf, s: Selection, f: Focus, practice: boolean) {
  const { t, width, height, aspect } = view(s, f);
  const refs = c
    .entries()
    .filter(
      (i) =>
        i.source === (practice ? "demo" : "local") &&
        i.review?.title &&
        i.review.category === f.category &&
        i.observed.ratio >= aspect / 1.25 &&
        i.observed.ratio <= aspect * 1.25
    )
    .map((i) => {
      const a = attributes(i),
        b = a.title!;
      return {
        id: i.id,
        name: i.file,
        page: i.page,
        ratio: round(i.observed.ratio),
        mood: labels.mood[a.mood],
        kind: labels.kind[a.kind],
        rank:
          Math.abs(Math.log(aspect / i.observed.ratio)) +
          (a.nameLength && t.characters ? Math.abs(a.nameLength - t.characters) * 0.04 : 0.15),
        width: b[2],
        height: b[3],
        scale: scale(width, height, b[2], b[3]),
      };
    })
    .sort((a, b) => a.rank - b.rank || a.id.localeCompare(b.id))
    .slice(0, 4)
    .map((e) => ({ ...e, image: dataURL(c.find(e.id).preview) }));
  const skills = (practice ? [] : shelf.active())
    .filter((r) => r.valid && r.category === f.category)
    .flatMap((r) => {
      const checked = shelf.load(r.id),
        range = checked.study.ratio!;
      if (aspect < range.min * 0.9 || aspect > range.max * 1.1) return [];
      const w = r.rules.find((v) => v.key === "width")?.target,
        h = r.rules.find((v) => v.key === "height")?.target;
      const tw = typeof w === "number" ? w : undefined,
        th = typeof h === "number" ? h : undefined;
      return [
        {
          id: r.id,
          name: r.label,
          examples: r.count,
          scale: scale(width, height, tw, th),
          width: tw,
          height: th,
          notes: r.rules.map((v) => v.title + " · " + v.display),
        },
      ];
    });
  return { refs, skills, width, height };
}
export function recommendation(c: Catalog, shelf: SkillShelf, s: Selection, spec: Source, practice: boolean) {
  const matches = recommendations(c, shelf, s, spec, practice);
  const item = [...matches.skills, ...matches.refs].find((e) => e.id === spec.id);
  if (!item) throw new DeskError("자료나 승인된 스킬이 달라졌어요. 추천을 다시 열어 주세요.");
  const edits = checkEdits(s, [{ key: spec.key, scale: item.scale }]);
  return {
    edits,
    label: item.name,
    digest: hash(JSON.stringify([spec, item.width, item.height, item.scale, item.name])),
  };
}
export async function archivePreview(c: Catalog, dir: string, id: string) {
  const folder = safeDir(join(safeDir(dir), runId.parse(id)));
  const proof = z
    .object({ file: z.string(), after: digest, approvedForProduction: z.literal(false) })
    .parse(JSON.parse(readLocal(join(folder, "receipt.json"), 128 * 1024).toString("utf8")));
  const png = readLocal(join(folder, "after.png"), 16 * 1024 * 1024),
    sha = hash(png);
  if (sha !== proof.after) throw new DeskError("PNG가 바뀌어 자료실에 등록하지 않았어요.");
  if (c.hasFile("local", sha)) return { added: false };
  const file = "Illustrator-" + id + ".png";
  const page = await enrich((await decode(png, "png", file))[0]!);
  if (c.hasFile("local", sha)) return { added: false };
  c.transaction(() => c.add("local", file, "png", sha, [page]));
  return { added: true };
}
