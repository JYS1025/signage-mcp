import { chrome, qaOutput } from "./qa.mjs";
import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";

const root = resolve(process.argv[2] ?? "examples/dental");
const result = qaOutput("review");
const scratch = result.dir;
const url = pathToFileURL(join(root, "review.html")).href;
const browser = await chrome();
const output = { chrome: browser.version(), views: [], downloads: [], requests: [], errors: [] };
try {
  const context = await browser.newContext({
    offline: true,
    serviceWorkers: "block",
    acceptDownloads: true,
    locale: "ko-KR",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  await page.route(/^https?:/i, (route) => {
    output.requests.push(new URL(route.request().url()).protocol);
    return route.abort();
  });
  page.on("pageerror", (e) => output.errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") output.errors.push(m.text().slice(0, 80));
  });
  await page.goto(url);
  for (const viewport of [
    { width: 1440, height: 1080 },
    { width: 390, height: 844 },
    { width: 320, height: 700 },
  ]) {
    await page.setViewportSize(viewport);
    for (const [id, width] of [
      ["a", 1200],
      ["b", 400],
      ["c", 160],
    ]) {
      await page.locator(`label[for="${id}"]`).click();
      assert(await page.locator("#" + id).isChecked());
      const sizes = await page
        .locator(".proof img:visible")
        .evaluateAll((images) => images.map((img) => [img.naturalWidth, img.clientWidth]));
      assert.deepEqual(
        sizes.map((a) => a[0]),
        [width, width]
      );
      assert(sizes.every((a) => a[1] <= a[0] && a[1] > 0));
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.equal(overflow, 0);
      output.views.push({ viewport: viewport.width, preview: width, rendered: sizes[0][1], overflow });
      await page.screenshot({ path: join(scratch, viewport.width + "-" + width + ".png"), fullPage: true });
    }
  }
  for (const [i, version] of ["v001", "v002"].entries()) {
    const [download] = await Promise.all([page.waitForEvent("download"), page.locator("a").nth(i).click()]);
    const data = readFileSync(await download.path());
    assert.deepEqual(data, readFileSync(join(root, version, "preview.png")));
    output.downloads.push({
      version,
      filename: download.suggestedFilename(),
      sha256: createHash("sha256").update(data).digest("hex"),
    });
  }
  assert.deepEqual(output.errors, []);
  assert.deepEqual(output.requests, []);
  console.log(JSON.stringify(output, null, 2));
} finally {
  await browser.close();
  result.finish();
}
