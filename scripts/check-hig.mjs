// Electron-only test with a new profile. Never reads a live selection, signs in or sends an AI request.
import { electronTest } from "./qa.mjs";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import axe from "axe-core";

const { packed, shots: screens, launch, report: saveReport } = electronTest("hig");
const report = {
  mode: packed ? "packaged" : "development",
  axe: axe.version,
  scenarios: [],
  errors: [],
  incomplete: [],
  violations: [],
  external: 0,
};
const { app, page } = await launch(report.errors, () => report.external++);
try {
  await app.evaluate(({ shell }) => {
    shell.openExternal = async () => {
      throw Error("외부 서비스 접근 금지");
    };
    globalThis.fetch = async () => {
      throw Error("외부 연결이 없어야 합니다");
    };
  });
  await page.evaluate(axe.source);
  await page.emulateMedia({ colorScheme: null });
  const click = (s) => page.locator(s).first().click();
  const name = (s) => page.getByRole("button", { name: s, exact: true }).last();
  const press = (s) => page.keyboard.press(s);
  const see = (s) => page.locator(s).first().waitFor();
  const dismiss = async () => {
    await press("Escape");
    await page.locator("dialog[open]").waitFor({ state: "detached" });
  };
  const menu = async (label) => {
    const found = await app.evaluate(({ Menu, BrowserWindow }, label) => {
      const appMenu = Menu.getApplicationMenu();
      const item = appMenu.items.flatMap((i) => i.submenu?.items || []).find((i) => i.label === label);
      if (!item) return false;
      item.click(item, BrowserWindow.getAllWindows()[0], {});
      return true;
    }, label);
    assert(found, "메뉴를 찾을 수 없음 " + label);
    await page.waitForTimeout(80);
  };
  const set = async (w, h, mode) => {
    await app.evaluate(
      ({ BrowserWindow, nativeTheme }, [w, h, mode]) => {
        nativeTheme.themeSource = mode;
        BrowserWindow.getAllWindows()[0].setContentSize(w, h);
      },
      [w, h, mode]
    );
    await page.waitForFunction((m) => matchMedia("(prefers-color-scheme: dark)").matches === (m === "dark"), mode);
    await page.waitForTimeout(160);
  };
  const check = async (tag, scan = true) => {
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map((i) => i.decode().catch(() => {})));
    });
    await page.waitForTimeout(90);
    const data = await page.evaluate(() => {
      const dialog = [...document.querySelectorAll("dialog[open]")].at(-1);
      const root =
        dialog ??
        document.querySelector(document.body.classList.contains("compact") ? "#companion" : "#workspace");
      const shown = (el) => el.getClientRects().length && getComputedStyle(el).visibility !== "hidden";
      const label = (el) => el.id || String(el.className) || el.nodeName;
      const bounds = [
        ...root.querySelectorAll(
          "button,select,textarea,input:not([type=radio],[type=checkbox]),h1,h2,h3,summary"
        ),
      ].filter(shown);
      const clip = [];
      for (const el of bounds) {
        const rect = el.getBoundingClientRect();
        if (
          rect.left < -2 ||
          rect.right > innerWidth + 2 ||
          ((el.tagName === "BUTTON" || el.tagName === "SUMMARY") && el.scrollWidth > el.clientWidth + 3)
        )
          clip.push(label(el));
      }
      for (const x of root.querySelectorAll(
        "#panel-body,#top,.page,.form-scroll,.modal-body,.modal-foot,.work,.tools,.compact-bar,.classification,.lab,.card,.panel-card,.prompt"
      )) {
        if (shown(x) && x.scrollWidth > x.clientWidth + 3)
          clip.push(label(x) + ":" + x.scrollWidth + ">" + x.clientWidth);
      }
      const small = bounds
        .filter((el) => el.tagName === "BUTTON" && (el.clientHeight < 21 || el.clientWidth < 21))
        .map(label);
      return {
        width: innerWidth,
        height: innerHeight,
        dark: matchMedia("(prefers-color-scheme: dark)").matches,
        controls: bounds.length,
        clip,
        small,
      };
    });
    report.scenarios.push({ tag, ...data });
    if (data.clip.length || data.small.length) report.errors.push([tag, data.clip, data.small]);
    // Native capture is needed at non-100% webContents zoom. CDP can crop to the CSS viewport.
    const capture = await app.evaluate(async ({ BrowserWindow }) => {
      const shot = await BrowserWindow.getAllWindows()[0].capturePage();
      return shot.toPNG({ scaleFactor: 1 }).toString("base64");
    });
    writeFileSync(join(screens, tag + ".png"), Buffer.from(capture, "base64"), { flag: "wx" });
    if (scan) {
      const results = await page.evaluate(async () => {
        const out = await globalThis.axe.run(document, {
          runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
          resultTypes: ["incomplete", "violations"],
        });
        return {
          violations: out.violations.map((v) => ({
            rule: v.id,
            impact: v.impact,
            why: v.nodes[0]?.failureSummary,
            nodes: v.nodes.map((n) => n.target.join(" ")),
          })),
          incomplete: out.incomplete.map((v) => ({
            id: v.id,
            nodes: v.nodes.map((n) => n.target.join(" ")),
            reason: v.nodes[0]?.failureSummary,
          })),
        };
      });
      for (const v of results.violations) report.violations.push({ tag, ...v });
      if (results.incomplete.length) report.incomplete.push({ tag, rules: results.incomplete });
    }
    console.log(
      tag,
      data.width + "x" + data.height,
      "오류",
      report.errors.length,
      "자동 검사 지적",
      report.violations.length
    );
  };
  await set(442, 870, "dark");
  await check("23-dark-home");
  await menu("AI 연결…");
  await see(".account-sheet");
  await check("24-dark-account");
  await menu("작업 기록");
  assert(await page.locator(".account-sheet").isVisible());
  await dismiss();
  await set(380, 570, "light");
  await check("25-min-panel");
  await click("#panel-help");
  await check("26-help");
  const opened = app.waitForEvent("window", { timeout: 12000 });
  await name("그림으로 따라 하기").click();
  const book = await opened;
  await book.waitForLoadState("load");
  await book.getByRole("heading", { name: "Illustrator 옆에서 간판 고치기" }).waitFor({ timeout: 6000 });
  assert.equal(await book.locator("figure img").count(), 10);
  const protections = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((v) => v.getParentWindow() !== null);
    const opts = w.webContents.getLastWebPreferences();
    return {
      preload: !!opts.preload,
      javascript: opts.javascript,
      node: opts.nodeIntegration,
      sandbox: opts.sandbox,
    };
  });
  assert.deepEqual(protections, { preload: false, javascript: false, node: false, sandbox: true });
  await book.locator('nav a[href="#part6"]').click();
  await book.waitForURL("**#part6");
  await menu("그림으로 따라 하기");
  assert.equal(app.windows().length, 2);
  await book.screenshot({ path: join(screens, "52-guide.png") });
  const closed = book.waitForEvent("close", { timeout: 5000 });
  // Exercise Electron's native before-input-event, which web-only key injection bypasses.
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((v) => v.getParentWindow() !== null);
    w.focus();
    w.webContents.sendInputEvent({ type: "keyDown", keyCode: "Escape" });
  });
  await closed;
  assert.equal(app.windows().length, 1);
  report.manual = { ...protections, pages: 10, anchor: 6, closed: true };
  await page.bringToFront();
  await click("#practice");
  await see("#directive");
  await click("#sampleRequest");
  await press("Meta+Enter");
  await see("#panelApply");
  await check("27-min-proposal");
  await name("수정하기").click();
  await check("28-min-selection");
  await click(".obj");
  await check("29-min-form");
  await dismiss();
  await name("처음으로").click();
  await menu("확대");
  await menu("확대");
  await check("30-zoom-home");
  await click("#panel-account");
  await name("Gemini").click();
  await check("31-zoom-settings");
  await dismiss();
  await menu("원래 크기");
  await menu("시안 만들기");
  await see("#businessName");
  await set(1350, 886, "dark");
  await check("32-dark-editor");
  await click("#toggle-nav");
  await click("#toggle-properties");
  assert(!(await page.locator("#sidebar").isVisible()));
  assert(!(await page.locator("#inspector").isVisible()));
  await check("33-canvas");
  await menu("사이드바 보기 전환");
  await menu("간판 정보 보기 전환");
  await see("#sidebar");
  await see("#inspector");
  await click("#fine summary");
  await check("34-open-fields");
  await click("#fine summary");
  await set(980, 660, "light");
  await check("35-min-studio");
  await menu("확대");
  await menu("확대");
  await check("36-zoom-studio");
  await menu("자료실에서 찾기");
  await see(".empty");
  await check("37-empty");
  await name("연습 자료 불러오기").click();
  await see(".asset");
  await check("38-zoom-library");
  await menu("자료실에서 찾기");
  assert(await page.locator("#find-reference").evaluate((n) => document.activeElement === n));
  await menu("원래 크기");
  await set(1310, 860, "dark");
  await check("39-dark-library");
  await click(".asset");
  await check("40-dark-inspect");
  await dismiss();
  await menu("디자인 스킬");
  await see(".scope");
  await page.locator(".scope select").first().selectOption("demo");
  await name("규칙 찾기").click();
  await see(".rule");
  await check("41-dark-rules");
  await set(980, 660, "light");
  await menu("확대");
  await menu("확대");
  await check("42-zoom-rules");
  await menu("원래 크기");
  await menu("작업 기록");
  await see(".empty");
  await check("43-empty-history");
  await menu("시안 만들기");
  await set(1150, 780, "light");
  await page.emulateMedia({ reducedMotion: "reduce", contrast: "more" });
  await page.locator("#businessName").fill("한글과 숫자 123 예제");
  await page.waitForTimeout(550);
  await check("44-contrast");
  await click("[data-version=compare]");
  await check("45-compare");
  await menu("Illustrator 도우미");
  await see("#companion");
  await check("46-contrast-panel");
  await click("#practice");
  await see("#sampleRequest");
  await click("#sampleRequest");
  await set(420, 780, "dark");
  await check("47-dark-edit");
  await name("처음으로").click();
  await menu("작업 기록");
  await see(".empty");
  await menu("새 작업");
  await see("#businessName");
  await name("취소").click();
  assert.equal(await page.locator("#businessName").inputValue(), "한글과 숫자 123 예제");
  await menu("새 작업");
  await name("바꾸기").click();
  await page.waitForFunction(() => document.querySelector("#businessName").value === "");
  await page.locator("#businessName").fill("시험용치과");
  await menu("시안 저장");
  await page.getByText("저장됨", { exact: true }).waitFor();
  await menu("작업 기록");
  await see(".record");
  await set(1050, 720, "light");
  await check("48-records");
  assert.equal(report.external, 0);
  assert.deepEqual(report.errors, []);
  assert.deepEqual(report.violations, []);
  assert.deepEqual(report.incomplete, []);
} finally {
  await app.close();
  saveReport("hig-report.json", report);
}
