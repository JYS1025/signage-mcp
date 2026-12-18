import { PNG } from "pngjs";
import { z } from "zod";
import { asBrief } from "../form.js";
import { initialPlan } from "../design.js";
import { renderLocal } from "../render.js";
import { signature } from "../reference.js";
import { DeskError } from "../errors.js";
import { inputs } from "../illustrator/session.js";
import { Catalog, filters } from "./catalog.js";
import { analyzePixels, sector, kind, mood } from "./features.js";
import { compareDemo, discover, studyWithCases } from "./lab.js";
import { seedSamples } from "./samples.js";

// Populate only on the first request. No filesystem path, saved catalog or model-provided data source.
let cache: Promise<Catalog> | undefined;
async function createExamples() {
  const db = new Catalog(null);
  try {
    await seedSamples(db, async (preview, name) => {
      const { width, height, data } = PNG.sync.read(preview);
      return { page: 1, preview, ...analyzePixels(width, height, data, { width, height, unit: "px" }, name) };
    });
    db.db.exec("PRAGMA query_only=ON");
    return db;
  } catch (err) {
    db.close();
    throw err;
  }
}
const examples = () => (cache ??= createExamples());
// Portable review uses the built-in measurements only to exclude duplicate practice artwork.
export const exampleMeasurements = async () => (await examples()).entries().map((item) => item.observed);
const demo = { source: "synthetic", applied: false, published: false, productionApproved: false } as const;
export const referenceInput = filters
  .pick({
    category: true,
    kind: true,
    mood: true,
    shape: true,
    tone: true,
    tint: true,
    logo: true,
    page: true,
  })
  .extend({
    take: z.number().int().min(1).max(3).default(3),
    form: inputs.signage_plan_new.shape.form.optional(),
    includePreview: inputs.signage_plan_new.shape.includePreview,
  })
  .strict();

export async function references(raw: unknown) {
  const { form, includePreview, ...scope } = referenceInput.parse(raw);
  const similar = form
    ? { form, grid: signature(renderLocal(initialPlan(asBrief(form)), [400]).images.get(400)!) }
    : undefined;
  const db = await examples();
  const result = db.page({ ...scope, source: "demo" }, similar);
  return {
    ...demo,
    total: result.total,
    matched: result.filtered,
    page: scope.page,
    items: result.items.map(({ review: r, observed: o, match }) => ({
      category: r!.category,
      kind: r!.kind,
      mood: r!.mood,
      logo: r!.logo,
      titleBox: r!.title,
      ratio: o.ratio,
      shape: o.shape,
      tone: o.tone,
      tint: o.tint,
      colors: o.colors,
      ...(match ? { similarity: match.score, parts: match.parts } : {}),
    })),
    ...(includePreview && result.items.length
      ? {
          previewSource: "local-examples",
          chatImages: result.items.map(({ image }) => Buffer.from(image.slice(image.indexOf(",") + 1), "base64")),
        }
      : {}),
  };
}

export const studyInput = z
  .object({ category: sector.optional(), kind: kind.optional(), mood: mood.optional() })
  .strict();
export async function studyExamples(raw: unknown) {
  const { category, kind, mood } = studyInput.parse(raw);
  if (!category && (kind || mood)) throw new DeskError("종류나 분위기를 분석할 때는 업종도 지정해 주세요.");
  const rows = (await examples()).entries();
  if (!category) {
    const { suggestions } = discover(rows, "demo");
    return {
      ...demo,
      groups: suggestions.map(({ scope, count, missing, passed, why }) => ({
        category: scope.category,
        kind: scope.kind,
        mood: scope.mood,
        count,
        missing,
        passed,
        why,
      })),
    };
  }
  const cases = studyWithCases(rows, { source: "demo", category, kind, mood });
  const s = cases.result;
  return {
    ...demo,
    group: s.label,
    count: s.count,
    minimum: s.minimum,
    missing: Math.max(0, s.minimum - s.count),
    canPublish: false,
    candidates: s.passed.map((r) => r.key),
    comparison: compareDemo(rows, cases),
    tests: s.rules.map(({ support, exceptions, ...r }) => ({ ...r, exceptions: exceptions.length })),
    trace: s.trace,
  };
}
