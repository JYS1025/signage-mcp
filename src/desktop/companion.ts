import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { safeDir } from "../checkpoint.js";
import { inputs } from "../illustrator/session.js";
import { runId } from "../illustrator/adapter.js";
import { recent, proof } from "../illustrator/history.js";
import { PanelClient } from "../illustrator/client.js";
import { selectionTool } from "./selection-tool.js";
import { bounds, letter, type Selection } from "../illustrator/selection.js";
import {
  archivePreview,
  context,
  recommendation,
  recommendations,
  source,
  suggestCategory,
  type Source,
} from "../illustrator/references.js";
import type { Catalog } from "../catalog/catalog.js";
import type { SkillShelf } from "../catalog/lab.js";
import { DeskError } from "./network.js";
const selectionInfo = z
  .object({
    widthPt: z.number().positive(),
    heightPt: z.number().positive(),
    mode: z.enum(["RGB", "CMYK"]),
    artboard: z.number().int().positive(),
    boards: z.number().int().positive(),
    version: z.string(),
    name: z.string(),
    objects: z.number().int().positive(),
    items: z
      .array(
        z
          .object({
            key: letter,
            role: z.enum(["phone", "text", "vector"]),
            bounds,
            label: z.string().optional(),
            layer: z.string(),
            font: z.string().optional(),
            fontSize: z.number().optional(),
            tracking: z.number().optional(),
            characters: z.number().optional(),
          })
          .strict()
      )
      .min(1)
      .max(4),
  })
  .strict();
const handle = z.string().uuid();
const stale = () => new DeskError("선택이 달라졌거나 확인 시간이 지났어요. Illustrator에서 다시 선택해 주세요.");
export class Companion {
  private selection?: { id: string; practice: boolean; details: Selection; until: number };
  private plan?: { ticket: string; choice?: { spec: Source; digest: string } };
  private complete?: string;
  private viewed?: string;
  private client: PanelClient;
  constructor(
    base: string,
    readonly root: string,
    private catalog: Catalog,
    private shelf: SkillShelf
  ) {
    this.client = new PanelClient(base, root);
  }
  close() {
    return this.client.close();
  }
  async status() {
    const info = await this.client.call("signage_status");
    if (info.privatePanel !== true) throw new DeskError("전용 연결을 확인할 수 없어요.");
    return info;
  }
  folder(id?: unknown) {
    if (!id) {
      mkdirSync(this.root, { recursive: true, mode: 0o700 });
      return safeDir(this.root);
    }
    if (id !== this.complete && id !== this.viewed) throw stale();
    return safeDir(join(safeDir(this.root), runId.parse(id)));
  }
  async select(raw: unknown) {
    this.selection = undefined;
    this.plan = undefined;
    const picked = await this.client.call("signage_selection", inputs.signage_selection.parse(raw));
    if (picked.cancelled) return picked;
    const details = selectionInfo.parse(picked.details);
    const id = handle.parse(picked.selection);
    this.selection = { id, practice: picked.practice === true, details, until: Date.now() + 300000 };
    return { ...picked, category: suggestCategory(details) };
  }
  private current(id: unknown) {
    if (!this.selection || id !== this.selection.id || this.selection.until < Date.now()) throw stale();
    return this.selection;
  }
  ai(id: unknown, prompt: unknown) {
    return selectionTool(this.current(id).details, prompt);
  }
  choices(id: unknown, spec: unknown) {
    const s = this.current(id);
    return recommendations(this.catalog, this.shelf, s.details, context.parse(spec), s.practice);
  }
  private checkChoice(spec: Source) {
    const s = this.current(this.selection?.id);
    return recommendation(this.catalog, this.shelf, s.details, spec, s.practice);
  }
  async propose(raw: Record<string, unknown>) {
    this.plan = undefined;
    if (raw.form) {
      this.selection = undefined;
      const plan = await this.client.call("signage_plan_new", inputs.signage_plan_new.parse(raw));
      this.plan = { ticket: handle.parse(plan.ticket) };
      return plan;
    }
    const selected = this.current(raw.selection);
    const spec = raw.reference ? source.parse(raw.reference) : undefined;
    if (spec && (raw.prompt !== undefined || raw.edits !== undefined)) throw stale();
    const suggestion = spec ? this.checkChoice(spec) : undefined;
    const args = inputs.signage_plan_edit.parse(
      suggestion ? { selection: selected.id, edits: suggestion.edits } : raw
    );
    const plan = await this.client.call("signage_plan_edit", args);
    this.plan = {
      ticket: handle.parse(plan.ticket),
      choice: spec && suggestion ? { spec, digest: suggestion.digest } : undefined,
    };
    return { ...plan, reference: suggestion?.label };
  }
  async commit(ticket: unknown) {
    const p = this.plan;
    this.plan = undefined;
    if (!p || p.ticket !== ticket) throw stale();
    if (p.choice && this.checkChoice(p.choice.spec).digest !== p.choice.digest) throw stale();
    this.selection = undefined;
    const result = await this.client.call("signage_apply", { ticket });
    if (result.folder) this.complete = runId.parse(result.folder);
    return result;
  }
  history() {
    return recent(this.root);
  }
  async view(id: unknown) {
    const v = await proof(this.root, runId.parse(id));
    this.viewed = v.id;
    const preview = (b: Buffer) => "data:image/png;base64," + b.toString("base64");
    return { ...v, after: preview(v.after), before: v.before ? preview(v.before) : undefined };
  }
  async images(id: unknown) {
    if (!id || (id !== this.complete && id !== this.viewed)) throw stale();
    return proof(this.root, runId.parse(id));
  }
  async archive(id: unknown) {
    if (!id || (id !== this.complete && id !== this.viewed)) throw stale();
    return archivePreview(this.catalog, this.root, runId.parse(id));
  }
  async clear() {
    this.plan = undefined;
    this.selection = undefined;
    return this.client.call("signage_clear");
  }
}
