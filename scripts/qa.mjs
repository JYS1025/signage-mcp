// Tests share a disposable home, never a live account. Opt-in retention is limited to reports/screens.
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { chromium, _electron as electron } from "playwright-core";
import { generated, scratch } from "./workspace.mjs";

export function qaOutput(name) {
  if (process.env.SIGNAGE_KEEP_QA === "1") {
    const output = generated("qa", name);
    console.error("QA", output.dir);
    return output;
  }
  return { dir: scratch(name), finish() {} };
}

export function chrome() {
  return chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--disable-background-networking", "--disable-sync", "--no-first-run"],
  });
}

export function electronTest(name) {
  const root = scratch("studio-" + name);
  const home = join(root, "연습 계정");
  const profile = join(root, "profile");
  const output = qaOutput(name);
  const shots = join(output.dir, "screens");
  for (const dir of [home, profile, shots]) mkdirSync(dir, { mode: 0o700 });
  const packed = !!process.argv[2];
  const binary = packed ? resolve(process.argv[2]) : createRequire(import.meta.url)("electron");
  async function launch(errors, onExternal = () => errors.push("unexpected HTTP")) {
    const app = await electron.launch({
      executablePath: binary,
      args: ["--user-data-dir=" + profile, ...(packed ? [] : ["dist/src/desktop/main.js"])],
      cwd: packed ? root : process.cwd(),
      env: {
        HOME: home,
        USERPROFILE: home,
        LANG: "en_US.UTF-8",
        TMPDIR: root,
        PATH: "/usr/bin:/bin:/usr/sbin:/sbin",
      },
      timeout: 40000,
    });
    try {
      assert.equal(await app.evaluate(({ app }) => app.isPackaged), packed);
      assert.equal(await app.evaluate(({ app }) => app.getPath("userData")), profile);
      const page = await app.firstWindow();
      page.setDefaultTimeout(20000);
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (msg) => {
        if (msg.type() === "error") errors.push(msg.text().slice(0, 200));
      });
      page.on("request", (req) => {
        if (/^https?:/i.test(req.url())) onExternal();
      });
      await page.waitForSelector("body[data-ready=true]");
      return { app, page };
    } catch (err) {
      await app.close();
      throw err;
    }
  }
  function report(file, data) {
    writeFileSync(join(output.dir, file), JSON.stringify(data, null, 2) + "\n", { flag: "wx" });
    output.finish();
    console.log(JSON.stringify(data));
  }
  return { root, home, profile, shots, packed, binary, launch, report };
}
