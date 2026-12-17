import { chrome, qaOutput } from "./qa.mjs";
import { manualHtml, pageCount as count } from "./desktop-manual.mjs";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import axe from "axe-core";
import { PDFDocument } from "pdf-lib";

const result = qaOutput("guide");
const output = result.dir;
const path = join(output, "시작하기.html");
writeFileSync(path, manualHtml(), { flag: "wx" });
const browser = await chrome();
try {
  const page = await browser.newPage({ offline: true, serviceWorkers: "block", locale: "ko-KR" });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (/^https?:/.test(r.url())) errors.push("network");
  });
  await page.goto(pathToFileURL(path).href);
  assert.equal(await page.locator("figure img").count(), count);
  assert(await page.locator("img").evaluateAll((images) => images.every((i) => i.naturalWidth > 0)));
  await page.evaluate(axe.source);
  const viewports = [];
  for (const [width, colorScheme] of [
    [1366, "light"],
    [1060, "dark"],
    [768, "light"],
    [375, "dark"],
    [320, "light"],
  ]) {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width, height: 880 });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: join(output, width + ".png") });
    const results = await page.evaluate(async () =>
      (
        await globalThis.axe.run(document, {
          runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
        })
      ).violations.map((v) => v.id)
    );
    assert.deepEqual(results, []);
    for (let i = 1; i <= count; i++) {
      await page.click("a[href='#part" + i + "']");
      assert(page.url().endsWith("#part" + i));
      await page.click("#part" + i + " .back");
      assert(page.url().endsWith("#start"));
    }
    viewports.push({ width, colorScheme, links: 2 * count, violations: results.length });
  }
  await page.emulateMedia({ media: "print", colorScheme: "light" });
  const pdf = await page.pdf({ printBackground: true, preferCSSPageSize: true, outline: true, tagged: true });
  const report = await PDFDocument.load(pdf);
  assert.equal(report.getPageCount(), count);
  for (const p of report.getPages()) {
    assert(Math.abs(p.getWidth() - 595) < 2 && Math.abs(p.getHeight() - 842) < 2);
  }
  writeFileSync(join(output, "사용안내.pdf"), pdf, { flag: "wx" });
  assert.deepEqual(errors, []);
  writeFileSync(
    join(output, "manual.json"),
    JSON.stringify({ viewports, pages: count, layout: "A4", images: count, external: 0, errors }, null, 2) + "\n",
    { flag: "wx" }
  );
  console.log(JSON.stringify({ pages: count, viewports: viewports.length, errors }));
} finally {
  await browser.close();
  result.finish();
}
