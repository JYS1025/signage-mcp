// Synthetic Korean PDF output surfaces only. Never save a PDF as .ai or examine real customer files.
import assert from "node:assert/strict";
import { join } from "node:path";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { PDFDocument, rgb } from "pdf-lib";
import { create } from "fontkit";
import { bundleKey, root } from "./workspace.mjs";

export const fixtureNames = [
  "서울바른치과",
  "하늘미소치과",
  "푸른나무치과",
  "가온행복치과",
  "노을사랑치과",
  "새봄바다치과",
];
export async function artworkFixture(names, outlines = false) {
  const doc = await PDFDocument.create({ updateMetadata: false });
  doc.registerFontkit({ create });
  const font = outlines
    ? null
    : await doc.embedFont(readFileSync(join(root, "assets/fonts/Pretendard-ExtraBold.otf")), {
        customName: "Pretendard-ExtraBold",
      });
  for (const name of names) {
    const page = doc.addPage([1000, 225]);
    page.drawRectangle({ x: 0, y: 0, width: 1000, height: 225, color: rgb(1, 1, 1) });
    page.drawCircle({ x: 110, y: 112, size: 49, color: rgb(0.05, 0.63, 0.6) });
    if (font) page.drawText(name, { x: 207, y: 69, size: 120, font, color: rgb(0.05, 0.15, 0.32) });
    else
      for (let i = 0; i < 6; i++)
        page.drawSvgPath("M0 0 H82 V-32 H45 V-92 H0 Z", { x: 202 + i * 105, y: 62, color: rgb(0.05, 0.15, 0.32) });
  }
  return Buffer.from(await doc.save());
}

export async function seedDrawings(folder) {
  const paths = [];
  for (const [index, name] of fixtureNames.entries()) {
    const file = join(folder, "fixture-" + index + ".pdf");
    writeFileSync(file, await artworkFixture([name]), { flag: "wx", mode: 0o600 });
    paths.push(file);
  }
  return paths;
}

// Only called inside the synthetic HOME created by check-codex. All pins belong to this test.
export async function verifyDrawings(library, call) {
  const folder = join(library, "치과");
  assert(!readdirSync(folder).some((n) => n.endsWith(".pdf")));
  await seedDrawings(folder);
  const before = bundleKey(folder);
  const local = async (args) => {
    const r = await call("signage_local_skills", args);
    assert.doesNotMatch(JSON.stringify(r), /fixture-|[a-f0-9]{64}|Pretendard|치과|\.pdf|\d{6}|data:image/i);
    return r;
  };
  const start = await local({ action: "prepare", format: "pdf", category: "dental_clinic", kind: "wall" });
  assert.equal(start.stage, "review");
  const area = join(library, start.folder);
  const read = (name) => readFileSync(join(area, name), "utf8");
  const pin = (name) => Number(/번호 (\d{6})/.exec(read(name))[1]);
  const cards = JSON.parse(read("구조.json")).cards;
  assert.equal(cards.length, 6);
  for (const card of cards) {
    assert.equal(card.observed.textCount, 1);
    assert.equal(card.observed.vectorCount, 2);
    assert.equal(card.estimated.matchedStyle.font, "Pretendard-ExtraBold");
    assert.equal(card.estimated.matchedStyle.typeRatio, 0.5333);
    assert.equal(card.estimated.matchedStyle.tracking, undefined);
  }
  const studied = await local({ action: "study", code: pin("목록.txt"), approved: [1, 2, 3, 4, 5, 6] });
  assert.equal(studied.stage, "candidate");
  const saved = await local({ action: "save", code: pin("후보.txt"), keys: ["font", "typeRatio", "width"] });
  assert.equal(saved.stage, "saved");
  const keys = JSON.parse(read("visual.json")).metrics;
  assert.deepEqual(keys, ["font", "typeRatio", "width"]);
  await call("signage_plan_new", {
    form: {
      category: "dental_clinic",
      businessName: "다솜연습치과",
      productionWidthMm: 4000,
      productionHeightMm: 900,
    },
  });
  const comparison = await call("signage_memory", {
    action: "suggest",
    source: "draft",
    kind: "wall",
    guide: start.folder,
  });
  const report = readFileSync(join(library, comparison.folder, "추천.txt"), "utf8");
  assert.match(report, /상호 글꼴.*Pretendard-ExtraBold.*현재 Pretendard-ExtraBold/);
  assert.match(report, /상호 글자 크기 비율.*53\.3%.*현재 \d/);
  assert.equal(bundleKey(folder), before);
  await call("signage_clear");
  return {
    source: "synthetic-pdf",
    files: cards.length,
    keys,
    firstDraftCompared: true,
    unchanged: true,
    realIllustrator: false,
  };
}
