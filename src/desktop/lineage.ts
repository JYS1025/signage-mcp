import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { hash, put, readLocal } from "../checkpoint.js";
import { itemId } from "../catalog/catalog.js";
import { digest } from "../catalog/features.js";
import { fields, projectId, type Fields } from "./agent.js";
import { modelId, provider } from "./vault.js";
import { DeskError } from "./network.js";

const source = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("ai"), service: provider, model: modelId }).strict(),
  z.object({ kind: z.literal("reference"), item: itemId }).strict(),
  z.object({ kind: z.literal("skill"), id: digest }).strict(),
]);
const keys = z.array(fields.keyof()).min(1).max(11);
const suggestion = z.object({ changed: keys, next: fields });
const anchor = z.object({ id: projectId, checkpoint: digest }).strict();
const record = z
  .object({
    format: z.literal(1),
    job: anchor,
    parent: anchor.nullable(),
    used: z.array(z.object({ source, fields: keys }).strict()).max(11),
  })
  .strict();
const envelope = z.object({ record, sha256: digest }).strict();
type Origin = z.infer<typeof source>;
type Suggestion = z.infer<typeof suggestion> & { source: Origin };
type Target = z.infer<typeof anchor>;
const stale = () => new DeskError("이전 시안과 작업 기록의 연결을 확인하지 못했어요.");
export function readLineage(dir: string, id: string, sha?: string) {
  const p = join(dir, "studio.json");
  if (!existsSync(p)) return null;
  const entry = envelope.parse(JSON.parse(readLocal(p, 16384).toString("utf8")));
  const data = entry.record;
  if (
    data.job.id !== id ||
    data.parent?.id === id ||
    (sha && data.job.checkpoint !== sha) ||
    hash(JSON.stringify(data)) !== entry.sha256
  )
    throw stale();
  return data;
}

// Only main-process proposals accepted in the review sheet may become part of this record.
// Keep field names and local identifiers, never API secrets, prompt text, PDF text or source paths.
export class Lineage {
  private offered?: { id: string; change: Suggestion };
  private accepted = new Map<keyof Fields, Suggestion>();
  reset() {
    this.offered = undefined;
    this.accepted.clear();
  }
  offer(origin: Origin, raw: unknown) {
    this.offered = undefined;
    const change = suggestion.safeParse(raw);
    if (!change.success || !raw || typeof raw !== "object") return raw;
    const id = randomUUID();
    this.offered = { id, change: { source: source.parse(origin), ...change.data } };
    return { ...raw, offer: id };
  }
  accept(id: string) {
    if (!this.offered || this.offered.id !== id) throw stale();
    const { change } = this.offered;
    this.offered = undefined;
    for (const key of change.changed) this.accepted.set(key, change);
    return change.next;
  }
  write(dir: string, job: Target, parent: Target | null, final: Fields) {
    const bySource = new Map<Origin, Array<keyof Fields>>();
    for (const [key, change] of this.accepted) {
      if (change.next[key] !== final[key]) continue;
      const list = bySource.get(change.source) ?? [];
      list.push(key);
      bySource.set(change.source, list);
    }
    const used = [...bySource].map(([source, fields]) => ({ source, fields }));
    const data = record.parse({ format: 1, job, parent, used });
    put(dir, "studio.json", { record: data, sha256: hash(JSON.stringify(data)) });
  }
}
