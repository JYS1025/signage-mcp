// Runs Electron and two MCP clients. User account folders, network, application launches,
// clipboard, native dialogs and keychain are isolated or replaced with local fixtures.
import { electronTest } from "./qa.mjs";
import { mkdirSync, readFileSync, writeFileSync, readdirSync, existsSync, realpathSync } from "node:fs";
import { join, dirname } from "node:path";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { unzipSync } from "fflate";
import axe from "axe-core";
const { root, home, profile, shots, packed, binary, launch, report: saveReport } = electronTest("sub");
const report = {
  mode: packed ? "packaged" : "development",
  checks: [],
  screens: [],
  axe: axe.version,
  access: [],
  faults: [],
  clipboard: "fixture",
  network: "none",
  realAccounts: false,
  realSettings: false,
  illustrator: false,
};
const complete = (label) => {
  report.checks.push(label);
  console.log("✓", label);
};
let client;
const { app, page } = await launch(report.faults);
try {
  const guarded = await app.evaluate(
    ({ app, safeStorage, dialog, shell, clipboard }, paths) => {
      const oldPath = app.getPath.bind(app);
      app.getPath = (id) => (id === "home" ? paths.home : oldPath(id));
      const hub = (globalThis.connectionsTest = {
        out: [],
        external: [],
        desktop: [],
        confirmed: false,
        config: [],
        launches: 0,
      });
      globalThis.fetch = async () => {
        hub.launches++;
        throw Error("No external account");
      };
      const clipboardTrap = async () => {
        throw Error("No clipboard read");
      };
      clipboard.read = clipboard.readText = clipboardTrap;
      clipboard.writeText = async (text) => {
        hub.out.push({ text });
      };
      clipboard.write = async (items) => {
        const png = await items[0].getType("image/png");
        hub.out.push({ png: png.type === "image/png" && png.size > 100 });
      };
      shell.openPath = async (file) => {
        hub.desktop.push(file);
        return "";
      };
      shell.openExternal = async (url) => {
        hub.external.push(url);
      };
      shell.showItemInFolder = (file) => {
        hub.mcpb = file;
      };
      dialog.showMessageBox = async (_owner, opts) => {
        hub.config.push({
          safe: opts.cancelId === 0 && opts.defaultId === 0,
          google: opts.detail?.includes(paths.home) && opts.detail?.includes("모든 Antigravity 프로젝트"),
        });
        return { response: hub.confirmed ? 1 : 0 };
      };
      safeStorage.isEncryptionAvailable = () => true;
      safeStorage.encryptString = (s) => Buffer.from(s).reverse();
      safeStorage.decryptString = (b) => Buffer.from(b).reverse().toString();
      return [
        app.getPath("home") === paths.home,
        app.getPath("userData") === paths.profile,
        clipboard.read === clipboardTrap,
        clipboard.writeText.toString().includes("hub.out"),
        clipboard.write.toString().includes("hub.out"),
        shell.openPath.toString().includes("hub.desktop"),
        shell.openExternal.toString().includes("hub.external"),
        shell.showItemInFolder.toString().includes("hub.mcpb"),
        app.isPackaged === paths.packed,
      ];
    },
    { home, profile, packed: !!packed }
  );
  assert(guarded.every(Boolean), "System interaction must be stubbed");
  await page.evaluate(axe.source);
  const appData = () => app.evaluate(() => globalThis.connectionsTest);
  const yes = (v) =>
    app.evaluate((_, v) => {
      globalThis.connectionsTest.confirmed = v;
    }, v);
  const button = (label) => page.getByRole("button", { name: label, exact: true }).last();
  const press = (label) => button(label).click();
  const click = (s) => page.locator(s).first().click();
  const see = (label) => page.getByText(label, { exact: false }).first().waitFor();
  const esc = () => page.keyboard.press("Escape");
  const check = async (tag) => {
    await page.waitForTimeout(170);
    const capture = await app.evaluate(async ({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows()[0];
      const shot = await w.capturePage();
      const [width, height] = w.getContentSize();
      return shot.resize({ width, height, quality: "best" }).toPNG({ scaleFactor: 1 }).toString("base64");
    });
    const png = Buffer.from(capture, "base64");
    if (tag.endsWith("-small")) {
      const factor = png.readUInt32BE(16) / 380;
      assert(factor >= 1);
      assert.equal(png.readUInt32BE(20), 570 * factor);
    }
    writeFileSync(join(shots, tag + ".png"), png, { flag: "wx" });
    report.screens.push(tag);
    const local = await page.evaluate(async () => {
      const panel = [...document.querySelectorAll("dialog[open]")].at(-1);
      const bad = [];
      for (const field of panel.querySelectorAll("button,.modal-body,.provider-panel,textarea,select")) {
        const r = field.getBoundingClientRect();
        if (r.width > 0 && (field.scrollWidth > field.clientWidth + 2 || r.left < -1 || r.right > innerWidth + 1))
          bad.push(field.className || field.tagName);
      }
      for (const control of panel.querySelectorAll(".modal-foot button")) {
        const r = control.getBoundingClientRect();
        if (r.width > 0 && (r.top < 0 || r.bottom > innerHeight + 1 || r.height < 24)) bad.push("footer");
      }
      const a = await window.axe.run(document, {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
      });
      return {
        bad,
        issues: a.violations.map((v) => ({ id: v.id, where: v.nodes.map((n) => n.target).slice(0, 3) })),
        incomplete: a.incomplete.map((x) => x.id),
      };
    });
    if (local.bad.length || local.issues.length || local.incomplete.length) report.access.push({ tag, ...local });
  };
  await page.emulateMedia({ colorScheme: null });
  const size = async (small) => {
    await app.evaluate(({ BrowserWindow, nativeTheme }, small) => {
      nativeTheme.themeSource = small ? "dark" : "light";
      const w = BrowserWindow.getAllWindows()[0];
      w.setContentSize(small ? 380 : 442, small ? 570 : 870);
      w.webContents.setZoomFactor(small ? 1.2 : 1);
    }, small);
    await page.waitForFunction((v) => matchMedia("(prefers-color-scheme: dark)").matches === v, small);
    await page.waitForTimeout(180);
  };
  await size(false);
  const folder = join(home, ".gemini", "config");
  const file = join(folder, "mcp_config.json");
  const prior = '{"mcpServers":{"other":{"command":"old-local-fixture"}}}\n';
  mkdirSync(folder, { recursive: true });
  writeFileSync(file, prior, { mode: 0o600, flag: "wx" });
  await click("#panel-account");
  assert.equal(await page.locator("input[type=password]").count(), 0);
  assert.equal(await page.evaluate(() => typeof window.atelier.connect), "undefined");
  await press("Claude");
  await check("55-claude-signin");
  await press("Claude 열기");
  await press("도구 연결");
  await check("56-claude-extension");
  await press("Claude 확장 만들기");
  await page.waitForTimeout(180);
  assert(!(await appData()).mcpb);
  await yes(true);
  await press("Claude 확장 만들기");
  await see("Claude에 확장 설치");
  const path = (await appData()).mcpb;
  assert(path.normalize().startsWith((profile + "/").normalize()));
  assert(existsSync(path));
  const entries = unzipSync(readFileSync(path));
  const manifest = JSON.parse(Buffer.from(entries["manifest.json"]).toString());
  assert.equal(manifest.tools.length, 8);
  const extensionRoot = join(root, "Claude");
  mkdirSync(join(extensionRoot, "server"), { recursive: true });
  for (const key of ["manifest.json", "server/index.cjs", "icon.png", "README.md", "LICENSE-Illustrator-MCP.txt"])
    writeFileSync(join(extensionRoot, key), entries[key], { flag: "wx" });
  const setup = manifest.server.mcp_config;
  assert.equal(setup.command, "node");
  assert.deepEqual(setup.args, ["${__dirname}/server/index.cjs"]);
  const claude = { command: process.execPath, args: [join(extensionRoot, "server/index.cjs")] };
  await esc();
  await press("Gemini");
  await press("Gemini 열기");
  await check("57-gemini-signin");
  await press("도구 연결");
  await check("58-google-tools");
  await size(true);
  await check("64-google-small");
  await size(false);
  await yes(false);
  await press("Antigravity에 도구 추가");
  await page.waitForTimeout(160);
  assert.equal(readFileSync(file, "utf8"), prior);
  await yes(true);
  await press("Antigravity에 도구 추가");
  await see("Antigravity 설정 추가");
  const old = readdirSync(dirname(file)).find((k) => k.endsWith(".bak"));
  assert.equal(readFileSync(join(folder, old), "utf8"), prior);
  const parsed = JSON.parse(readFileSync(file, "utf8"));
  assert.deepEqual(parsed.mcpServers.other, { command: "old-local-fixture" });
  const google = parsed.mcpServers["signage-studio"];
  assert.equal(realpathSync(google.command).normalize(), realpathSync(binary).normalize());
  assert.deepEqual(google.args.slice(1), ["--subscription", "gemini"]);
  await esc();
  await press("Antigravity에 도구 추가");
  await see("이미 추가한 도구입니다");
  await esc();
  assert.equal(readdirSync(folder).length, 2);
  assert((await appData()).config.every((x) => x.safe));
  assert((await appData()).config.some((x) => x.google));
  assert.deepEqual((await appData()).external, ["https://claude.ai/new", "https://gemini.google.com/app"]);
  complete("키 입력 없는 계정 선택, 설치 취소, Claude 확장 생성과 Google 모의 설정 보존·중복 방지");
  await press("직접 전달");
  await press("Gemini 선택");
  await click("#practice");
  const fill = () => page.locator("#directive").fill("상호명을 조금 더 크게");
  const begin = async () => {
    await fill();
    await click("#aiInterpret");
    await see("선택 항목의 종류");
    assert.equal(await page.locator('input[type="password"]').count(), 0);
    await press("계속");
    await see("요청 준비 완료");
  };
  await begin();
  await check("59-chat-paste");
  await size(true);
  await check("65-paste-small");
  await size(false);
  assert.deepEqual((await appData()).out, []);
  await press("요청문 복사하고 열기");
  await see("복사했어요");
  const prompt = (await appData()).out.at(-1).text;
  assert(prompt.includes("상호명을 조금 더 크게"));
  assert.doesNotMatch(prompt, /서울바른치과|02-0000-0000|연습용 치과|practice:|uuid|\.ai\b/);
  const answer = page.locator("textarea.answer");
  await answer.fill('{"edits":[{"key":"B","script":"bad"}]}');
  await press("답변 확인");
  await page.locator(".transfer-sheet .inline-error").waitFor();
  await answer.fill('{"edits":[{"key":"B","scale":105}]}');
  await press("답변 확인");
  await see("크기 105%");
  await press("수정하기");
  complete("복사 전 무전송, Gemini 직접 전달, 승인 전 제안 검사와 임의 명령 거절");
  const run = async (service, label, spec) => {
    await click("#panel-account");
    await press(label);
    await press("도구 연결");
    await press(label + " 선택");
    await begin();
    if (service === "claude") await check("60-claude-brief");
    const before = (await appData()).out.length;
    await press("연결 문장 복사하고 열기");
    await see("복사했어요");
    const out = (await appData()).out;
    assert.equal(out.length, before + 1);
    const phrase = out.at(-1).text;
    assert.doesNotMatch(phrase, /상호명|서울바른치과|02-0000-0000|고객|base64|\.ai\b/);
    const code = phrase.match(/[a-f0-9]{32}/)?.[0];
    assert(code);
    client = new Client({ name: "studio-protocol-proof", version: "1" });
    await client.connect(
      new StdioClientTransport({
        command: spec.command,
        args: spec.args,
        env: { HOME: home, USERPROFILE: home, PATH: "/usr/bin:/bin:/usr/sbin:/sbin", ...spec.env },
        cwd: home,
        stderr: "ignore",
      })
    );
    assert.equal((await client.listTools()).tools.length, 8);
    const call = async (name, args) => await client.callTool({ name, arguments: args });
    const got = await call("signage_request", { code });
    assert(!got.isError);
    assert(got.content[0].text.includes("상호명을 조금 더 크게"));
    assert((await call("signage_request", { code })).isError);
    await see("도구로 전달했어요");
    assert((await call("signage_reply", { code, proposal: { script: "bad" } })).isError);
    assert(!(await call("signage_reply", { code, proposal: { edits: [{ key: "B", scale: 105 }] } })).isError);
    await see("제안이 도착했어요");
    if (service === "gemini") await check("61-suggestion-ready");
    assert.equal(await page.locator("#panelApply").count(), 0);
    await press("답변 확인");
    await see("크기 105%");
    await press("수정하기");
    await closeClient();
    complete(label + " 설정에서 별도 MCP 실행, 토큰 재사용 차단, 제안이 도착한 뒤 사용자가 확인");
  };
  async function closeClient() {
    if (client) {
      await client.close();
      client = undefined;
    }
  }
  await run("claude", "Claude", claude);
  await run("gemini", "Gemini", google);
  await press("처음으로");
  await click("#panel-design");
  await click("#checks");
  await press("AI로 비교");
  await page.getByRole("combobox", { name: "계정 이용 방식" }).selectOption("copy");
  await page.locator(".dialog-image").waitFor();
  await press("계속");
  await press("이미지 복사");
  await see("이미지를 복사했어요");
  assert.equal((await appData()).out.at(-1).png, true);
  await check("62-image-handoff");
  await press("취소");
  await esc();
  await click("#account");
  await press("선택 해제");
  await esc();
  const state = await page.evaluate(async () => (await window.atelier.state()).data);
  assert.equal(state.selected, "chatgpt");
  assert(!state.ready.chatgpt);
  assert.equal((await appData()).launches, 0);
  assert(!JSON.stringify(state).includes("token"));
  assert(!existsSync(join(profile, "Illustrator")));
  complete("검토용 PNG 복사 형식, 취소와 선택 해제, 모델 요청 0건, 원본 도면 접근 0건");
  assert.deepEqual(report.faults, []);
  saveReport("subscription-report.json", report);
  assert.deepEqual(report.access, []);
} catch (e) {
  if (page && !page.isClosed()) {
    await page.screenshot({ path: join(shots, "failure.png"), scale: "css" });
    console.log((await page.locator("dialog").allInnerTexts()).join(" ").slice(0, 330), report.faults);
  }
  throw e;
} finally {
  await client?.close();
  await app.close();
}
