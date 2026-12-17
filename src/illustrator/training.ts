import { parseKorean, example } from "../brief.js";
import { initialPlan, validated } from "../design.js";
import { shape, type Box } from "../font.js";
import { renderLocal } from "../render.js";
import { problem } from "./script.js";
import { ptPerMm, inside, snapshot, type Edit } from "./selection.js";

function union(items: Box[]) {
  const x = Math.min(...items.map((i) => i.x)),
    y = Math.min(...items.map((i) => i.y));
  return {
    x,
    y,
    width: Math.max(...items.map((i) => i.x + i.width)) - x,
    height: Math.max(...items.map((i) => i.y + i.height)) - y,
  };
}
const sample = () => initialPlan({ ...parseKorean(example), phone: "02-0000-0000" });
function draw(plan: ReturnType<typeof sample>) {
  const { inspection: v, images } = renderLocal(plan, [1200]);
  const logo = union(v.items.filter((i) => i.name.startsWith("logo_")).map((i) => i.bounds));
  const text = v.items
    .filter((i) => i.type === "TextFrame")
    .map((i) => ({
      uuid: i.uuid.replaceAll("_", "-"),
      kind: "TextFrame",
      layer: i.layer,
      label: i.name,
      bounds: i.bounds,
      text: { value: i.contents, font: i.font, size: i.fontSize, tracking: i.tracking },
    }));
  const state = snapshot.parse({
    path: "practice:sample",
    name: "연습용 치과 간판",
    version: "연습",
    bytes: 1,
    modified: 1,
    count: 1,
    artboard: 0,
    boards: 1,
    mode: "RGB",
    width: v.widthPt,
    height: v.heightPt,
    layers: v.layers.length,
    objects: v.items.length + 1,
    selected: [
      { uuid: "practice:logo", kind: "GroupItem", layer: "02 심볼", label: "치아 심볼", bounds: logo },
      ...text,
    ],
  });
  return { state, image: images.get(1200)! };
}
export function training(edits: Edit[] = []) {
  const plan = sample(),
    before = draw(plan),
    s = before.state;
  if (!edits.length) return { ...before, before: before.image };
  for (const e of edits) {
    const selected = s.selected["ABCD".indexOf(e.key)]!;
    const b = selected.bounds,
      ratio = (e.scale ?? 100) / 100;
    const cx =
      (e.align === "center" || e.align === "centerX" ? s.width / 2 : b.x + b.width / 2) + (e.dxMm ?? 0) * ptPerMm;
    const cy =
      (e.align === "center" || e.align === "centerY" ? s.height / 2 : b.y + b.height / 2) +
      (e.dyMm ?? 0) * ptPerMm;
    if (selected.text) {
      const t = plan.elements.find((el) => el.name === selected.label);
      if (!t || t.type !== "text") throw problem("kind");
      t.content = e.replace ?? t.content;
      t.fontSize = selected.text.size * ratio;
      t.tracking = selected.text.tracking + (e.tracking ?? 0);
      const m = shape(t.content, t.fontSize, t.tracking);
      t.x = cx - m.width / 2;
      t.y = cy - m.height / 2;
      if (!inside(s, { x: t.x, y: t.y, width: m.width, height: m.height })) throw problem("outside");
    } else {
      if (
        !inside(s, {
          x: cx - (b.width * ratio) / 2,
          y: cy - (b.height * ratio) / 2,
          width: b.width * ratio,
          height: b.height * ratio,
        })
      )
        throw problem("outside");
      const move = (x: number, y: number): [number, number] => [
        cx + (x - b.x - b.width / 2) * ratio,
        cy + (y - b.y - b.height / 2) * ratio,
      ];
      for (const part of plan.elements)
        if (part.type === "path")
          for (const p of part.points) {
            [p.x, p.y] = move(p.x, p.y);
            if (p.in) p.in = move(p.in[0], p.in[1]);
            if (p.out) p.out = move(p.out[0], p.out[1]);
          }
    }
  }
  const after = draw(validated(plan));
  const boxes = after.state.selected.map((v) => v.bounds);
  for (const [index, a] of boxes.entries())
    for (const b of boxes.slice(index + 1))
      if (a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y)
        throw problem("overlap");
  if (after.image.equals(before.image)) throw problem("unchanged");
  return { ...after, before: before.image };
}
