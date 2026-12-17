import { z } from "zod";
import type { Reference } from "./reference.js";

const sector = z.enum(["dental_clinic", "academy", "hospital"]);
const fraction = z.number().finite().positive().max(1);
const sha = z.string().regex(/^[a-f0-9]{64}$/);
const span = z
  .object({ min: fraction, median: fraction, max: fraction })
  .strict()
  .refine((r) => r.min <= r.median && r.median <= r.max);
export const ReviewSchema = z
  .object({
    referenceId: z.string().regex(/^[a-z0-9_-]+$/),
    sourceSha256: sha,
    category: sector,
    businessNameUuid: z.string().min(1),
    useForAnalysis: z.literal(true),
    confirmedRole: z.literal("business_name"),
    reviewed: z.literal(true),
  })
  .strict();

// A draft is an observed range with supporting cases. It cannot change generation defaults.
export const SkillDraftSchema = z
  .object({
    schemaVersion: z.literal(1),
    category: sector,
    scope: z.literal("horizontal-name-bounds"),
    state: z.enum(["simulation", "awaiting-review"]),
    applied: z.literal(false),
    measure: z.literal("normalized-box"),
    width: span,
    height: span,
    evidence: z.array(sha).min(2),
    sampleCount: z.number().int().min(2),
  })
  .strict()
  .refine((d) => d.evidence.length === d.sampleCount && new Set(d.evidence).size === d.sampleCount);

type ReviewedCase = { reference: Reference; review?: unknown };
export function distribution(values: number[]) {
  const sorted = values.slice().sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
  return { min: sorted[0]!, median, max: sorted[sorted.length - 1]! };
}

// Group confirmed, measured title boxes by category. Source digests stand for original
// files, not artboards, revisions or filenames. No names or contact details leave this function.
export function proposeSkillDrafts(
  cases: ReviewedCase[],
  mode: "reference" | "simulation" = "reference",
  minSamples = 3
) {
  if (mode !== "reference" && mode !== "simulation") throw Error("잘못된 근거 범위");
  z.number().int().min(2).parse(minSamples);
  type Observation = { digest: string; w: number; h: number };
  const groups = new Map<z.infer<typeof sector>, Observation[]>();
  const counts = { unreviewed: 0, wrongSource: 0, noMeasuredTitle: 0, duplicate: 0, eligible: 0 };
  const seen = new Set<string>();
  for (const { reference: r, review } of cases) {
    if (
      mode === "reference"
        ? r.provenance !== "illustrator" || !r.originalArtworkSha256
        : r.provenance !== "fixture"
    ) {
      counts.wrongSource++;
      continue;
    }
    const result = ReviewSchema.safeParse(review);
    if (
      !result.success ||
      result.data.referenceId !== r.id ||
      (mode === "reference" && result.data.sourceSha256 !== r.originalArtworkSha256)
    ) {
      counts.unreviewed++;
      continue;
    }
    const approval = result.data;
    if (seen.has(approval.sourceSha256)) {
      counts.duplicate++;
      continue;
    }
    const items = r.observed.elements.filter((e) => e.uuid === approval.businessNameUuid);
    const e = items[0];
    const bounds = e?.normalizedBounds;
    const [x, y, w, h] = bounds ?? [];
    if (
      items.length !== 1 ||
      !e ||
      e.type !== "TextFrame" ||
      !e.contents?.trim() ||
      r.observed.aspect < 2.8 ||
      r.observed.aspect > 7 ||
      x === undefined ||
      y === undefined ||
      !w ||
      !h ||
      x < 0 ||
      y < 0 ||
      x + w > 1.000001 ||
      y + h > 1.000001
    ) {
      counts.noMeasuredTitle++;
      continue;
    }
    const group = groups.get(approval.category) ?? [];
    group.push({ digest: approval.sourceSha256, w, h });
    groups.set(approval.category, group);
    counts.eligible++;
    seen.add(approval.sourceSha256);
  }
  const drafts = [];
  for (const [category, items] of groups) {
    if (items.length < minSamples) continue;
    drafts.push(
      SkillDraftSchema.parse({
        schemaVersion: 1,
        category,
        scope: "horizontal-name-bounds",
        state: mode === "simulation" ? "simulation" : "awaiting-review",
        applied: false,
        measure: "normalized-box",
        width: distribution(items.map((i) => i.w)),
        height: distribution(items.map((i) => i.h)),
        sampleCount: items.length,
        evidence: items.map((i) => i.digest).sort(),
      })
    );
  }
  return { drafts, counts, minSamples, automaticApplication: false };
}
