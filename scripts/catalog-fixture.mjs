// Build a fresh, synthetic-only reference database. Never point this utility at a user's library.
import assert from "node:assert/strict";
import { galleryHtml } from "./gallery.mjs";
import { mkdirSync, readFileSync, readdirSync, renameSync } from "node:fs";
import { join } from "node:path";
import { zipSync, unzipSync } from "fflate";
import { Catalog } from "../dist/src/catalog/catalog.js";
import { seedDemo } from "../dist/src/catalog/import.js";
import { SkillShelf, simulation } from "../dist/src/catalog/lab.js";
import { labels } from "../dist/src/catalog/features.js";
import { featurePrint, hasVision, enrich } from "../dist/src/catalog/ocr.js";
import { decode } from "../dist/src/catalog/decode.js";
import { queryImage } from "../dist/src/catalog/agent.js";
import { fieldValues } from "../dist/src/desktop/agent.js";
import { example, parseKorean } from "../dist/src/brief.js";
import { initialPlan } from "../dist/src/design.js";
import { renderLocal } from "../dist/src/render.js";
import { hash, put } from "../dist/src/checkpoint.js";

// Callers supply an empty, disposable scratch directory, never a user's library.
export async function buildCatalog(staging) {
  const dir = join(staging, "demo");
  mkdirSync(dir, { mode: 0o700 });
  let db = new Catalog(dir);
  assert.equal((await seedDemo(db)).added, 20);
  db.close();
  db = new Catalog(dir);
  const sample = parseKorean(example),
    shelf = new SkillShelf(db);
  const counts = { dental_clinic: 8, academy: 6, hospital: 3, shop: 3 };
  const references = db.page({ source: "demo", take: 36 });
  assert.equal(references.items.length, 20);
  assert.equal(db.page({ source: "local" }).filtered, 0);
  assert.equal(shelf.active().length, 0);
  assert(!db.batches().length);
  const result = shelf.discover("demo");
  const rules = shelf.study({ source: "demo", category: "dental_clinic" });
  const wall = shelf.study({ source: "demo", category: "dental_clinic", kind: "wall" });
  assert(!rules.canPublish && rules.count === 8);
  assert(!rules.passed.some((r) => r.key === "palette"));
  assert(wall.passed.some((r) => r.key === "palette") && wall.count === 5);
  const preview = simulation(wall);
  const skill = join(dir, preview.name);
  mkdirSync(skill);
  put(skill, "SKILL.md", preview.guide);
  put(skill, "rules.json", preview.data);
  const vision = db.db
    .prepare(
      "SELECT revision,length(vector)/4 AS dimensions,count(*) AS count FROM embeddings GROUP BY revision,length(vector)"
    )
    .all();
  const checks = [];
  const names = {
    dental_clinic: "서울바른치과",
    academy: "바른수학학원",
    hospital: "한마음병원",
    shop: "초록문구",
  };
  for (const [category, businessName] of Object.entries(names)) {
    const input = { ...sample, category, businessName };
    const board = renderLocal(initialPlan(input), [1200]).images.get(1200);
    const item = await enrich((await decode(board, "png", "0001.png"))[0]);
    const q = queryImage(fieldValues(input));
    const top = db.page({ source: "demo", take: 3 }, { ...q, embedding: await featurePrint(q.png) }).items;
    assert.equal(db.page({ source: "demo", category }).filtered, counts[category]);
    assert(top.every((t) => t.review.category === category));
    checks.push({
      category,
      ocrEstimated: item.estimated.category,
      ocrNameLength: item.estimated.nameLength,
      retrieval: top.map((t) => ({
        example: t.file,
        category: t.review.category,
        score: t.match.score,
        parts: t.match.parts,
        usesPrint: t.match.featureDistance !== null,
      })),
    });
  }
  assert.equal(db.db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
  db.close();
  const cards = references.items.map(({ id, file, image, observed: o, review: r }) => ({
    id,
    name: file.replace(/^연습-/, "").replace(/\.png$/, ""),
    category: labels.category[r.category],
    kind: labels.kind[r.kind],
    mood: labels.mood[r.mood],
    tone: labels.tone[o.tone],
    tint: labels.tint[o.tint],
    logo: labels.logo[r.logo],
    ratio: +o.ratio.toFixed(2),
    colors: o.colors,
    role: r.title,
    tags: r.tags,
    image,
  }));
  const report = {
    source: "synthetic",
    simulation: true,
    realCustomers: 0,
    applied: false,
    productionApproved: false,
    examples: cards.length,
    counts,
    hasVision: hasVision(),
    vision,
    checks,
    discovery: result,
    study: rules,
    wallStudy: wall,
    registered: 0,
    sqliteSha256: hash(readFileSync(join(dir, "library.sqlite"))),
    files: cards.map(({ image, ...info }) => info),
  };
  put(dir, "report.json", report);
  const html = galleryHtml(cards, rules, wall);
  put(dir, "index.html", html);
  const files = Object.fromEntries(
    readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile())
      .map((e) => {
        const filename = join(e.parentPath, e.name);
        return [
          "signage-examples/" + filename.slice(dir.length + 1).replaceAll("\\", "/"),
          readFileSync(filename),
        ];
      })
  );
  const bytes = Buffer.from(zipSync(files, { level: 6, mtime: new Date(2025, 0, 1) }));
  const opened = unzipSync(bytes);
  assert.equal(Object.keys(opened).length, 5);
  for (const [path, data] of Object.entries(files)) assert.equal(hash(Buffer.from(opened[path])), hash(data));
  // Keep the verified SQLite database in the ZIP only. The preview and study can be opened directly.
  renameSync(join(dir, "library.sqlite"), join(staging, "library.sqlite"));

  return {
    dir,
    bytes,
    report,
    proof: {
      skill: preview.name,
      sqliteSha256: report.sqliteSha256,
      counts,
      vision,
      ocr: checks.map((c) => [c.category, c.ocrEstimated, c.ocrNameLength]),
      top3SameCategory: checks.length,
      approved: 0,
    },
  };
}
