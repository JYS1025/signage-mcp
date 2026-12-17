import { buildCatalog } from "./catalog-fixture.mjs";
import { scratch } from "./workspace.mjs";
import { chrome, qaOutput } from "./qa.mjs";
import axe from "axe-core";
import assert from "node:assert/strict";
import { resolve, join } from "node:path";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { unzipSync } from "fflate";
import { hash } from "../dist/src/checkpoint.js";
const mode = [
  { width: 1340, colorScheme: "light" },
  { width: 375, colorScheme: "light" },
  { width: 1024, colorScheme: "dark" },
  { width: 320, colorScheme: "dark" },
];
const dir = resolve(process.argv[2] ?? "examples/library");
const report = JSON.parse(readFileSync(join(dir, "report.json"), "utf8"));
if (process.argv.length !== 2 && process.argv.length !== 4) throw Error("test:gallery [예제 폴더 ZIP 경로]");
const fresh = process.argv[3] ? undefined : await buildCatalog(scratch("gallery-kit"));
// The SQLite bytes and Vision output depend on the machine. Compare each pair to its own report.
const expected = fresh?.report ?? report;
const zip = unzipSync(fresh?.bytes ?? readFileSync(resolve(process.argv[3])));
assert.equal(Object.keys(zip).length, 5);
for (const path of ["index.html", "report.json", "library.sqlite"])
  assert(Object.hasOwn(zip, "signage-examples/" + path));
for (const [key, bytes] of Object.entries(zip)) {
  assert.match(
    key,
    /^signage-examples\/(?:index\.html|report\.json|library\.sqlite|signage-demo-[a-z0-9-]+\/(?:SKILL\.md|rules\.json))$/
  );
  const path = key.slice("signage-examples/".length);
  assert.equal(
    hash(Buffer.from(bytes)),
    path === "library.sqlite" ? expected.sqliteSha256 : hash(readFileSync(join(fresh?.dir ?? dir, path)))
  );
  if (fresh && path !== "library.sqlite" && path !== "report.json")
    assert.equal(hash(Buffer.from(bytes)), hash(readFileSync(join(dir, path))), path);
}
if (fresh) {
  for (const key of ["source", "counts", "files", "study", "wallStudy", "discovery"])
    assert.deepEqual(expected[key], report[key], key);
}
assert.equal(report.examples, 20);
assert.equal(report.realCustomers, 0);
assert.equal(report.registered, 0);
const result = qaOutput("gallery");
const dirOut = result.dir;
const browser = await chrome();
const errors = [];
try {
  const context = await browser.newContext({ offline: true, serviceWorkers: "block", locale: "ko-KR" });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  await page.route(/^https?:/i, (route) => {
    errors.push("외부 요청 발생");
    return route.abort();
  });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text().slice(0, 80));
  });
  await page.goto(pathToFileURL(join(dir, "index.html")).href);
  const cards = page.locator("article:visible");
  assert.equal(await cards.count(), 20);
  assert(await page.locator("img").evaluateAll((list) => list.every((i) => i.naturalWidth > 200)));
  await page.evaluate(axe.source);
  const testUI = async () => {
    const info = await page.evaluate(async () => {
      const report = await globalThis.axe.run(document, {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
      });
      return report.violations.map((f) => [f.id, f.nodes[0].target, f.nodes[0].failureSummary]);
    });
    assert.deepEqual(info, []);
    assert(
      await page.evaluate(() =>
        [document.documentElement, ...document.querySelectorAll("dialog[open], .results, #display, .photo")].every(
          (i) => i.scrollWidth <= i.clientWidth + 2
        )
      )
    );
  };
  for (const { width, colorScheme } of mode) {
    await page.emulateMedia({ colorScheme });
    await page.mouse.move(0, 0);
    await page.setViewportSize({ width, height: 880 });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.screenshot({ path: join(dirOut, width + ".png") });
    await testUI();
    await page.locator("#query").fill("서울바른");
    assert.equal(await cards.count(), 1);
    await cards.locator(".open").click();
    assert.equal(await page.locator("#display h3").textContent(), "서울바른치과");
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("dialog[open]").count(), 0);
    await page.locator("#query").fill("검색결과가없는이름");
    assert.equal(await cards.count(), 0);
    await page.click("#reset");
    await page.selectOption("#category", { label: "치과" });
    assert.equal(await cards.count(), 8);
    await page.selectOption("#attribute", { label: "벽면 간판" });
    assert.equal(await cards.count(), 5);
    await page.selectOption("#attribute", { label: "어두운 배경" });
    assert.equal(await cards.count(), 3);
    await page.click("#reset");
    assert.equal(await cards.count(), 20);
    await cards.first().locator(".pick").click();
    assert(await page.locator("#pair").isDisabled());
    await page.selectOption("#attribute", { label: "어두운 배경" });
    await cards.first().locator(".pick").click();
    assert.equal(await page.locator(".pick[aria-pressed=true]").count(), 2);
    assert(await cards.nth(1).locator(".pick").isDisabled());
    await page.click("#pair");
    assert.equal(await page.locator("#display section").count(), 2);
    assert.equal(await page.locator("#display .palette span").count(), 6);
    await page.locator("#showBounds").setChecked(true);
    assert.equal(await page.locator("#display .rect:visible").count(), 2);
    assert(
      await page.evaluate(() =>
        [...document.querySelectorAll("#display .rect")].every((el) => {
          const b = el.getBoundingClientRect(),
            p = el.parentElement.getBoundingClientRect();
          return (
            b.x >= p.x &&
            b.y >= p.y &&
            b.right <= p.right + 1 &&
            b.bottom <= p.bottom + 1 &&
            b.width > p.width * 0.25
          );
        })
      )
    );
    await page.screenshot({ path: join(dirOut, width + "-compare.png") });
    await testUI();
    await page.click("#done");
    await page.click("#empty");
    assert.equal(await page.locator(".pick[aria-pressed=true]").count(), 0);
    await page.click("#reset");
    await page.click('a[href="#study"]');
    assert.equal(await page.locator("tbody tr").count(), 10);
    await page.screenshot({ path: join(dirOut, width + "-skills.png") });
    await page.click("#walls");
    assert.equal(await cards.count(), 5);
    await page.click("#reset");
    await page.click('a[href="#"]');
    await page.waitForFunction(() => window.scrollY < 2);
  }
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify(
      {
        browser: browser.version(),
        widths: mode.map((m) => m.width),
        filtersByName: true,
        darkMode: true,
        compare: { cards: 2, swatches: 6, boxes: 2 },
        axe: axe.version,
        violations: 0,
        approved: 0,
        externalRequests: 0,
        counts: [20, 8, 5, 3, 20],
        archive: Object.keys(zip).length,
        errors,
      },
      null,
      2
    )
  );
} finally {
  await browser.close();
  result.finish();
}
