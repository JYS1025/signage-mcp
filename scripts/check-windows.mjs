import { manualHtml } from "./desktop-manual.mjs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileHash } from "./workspace.mjs";
import { resolve, basename } from "node:path";
import { createHash } from "node:crypto";
import { windowsRuntime } from "./windows-runtime.mjs";
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const name = `SignageStudio-${pkg.version}-windows-x64.zip`;
const stable = resolve("deliverables", name);
const zip = resolve(process.argv[2] ?? stable);
const verified = JSON.parse(readFileSync("docs/evidence/desktop/windows.json", "utf8"));
assert.equal(basename(zip), name);
const sha256 = fileHash(zip);
if (zip === stable) assert.equal(sha256, verified.sha256);
const digest = (buf) => createHash("sha256").update(buf).digest("hex");
assert.equal(readFileSync(zip + ".sha256", "utf8").trim(), sha256 + "  " + name);
const raw = (...args) => execFileSync("unzip", args, { maxBuffer: 350 * 1024 ** 2 });
raw("-tq", zip);
const filelist = raw("-Z1", zip)
  .toString()
  .trim()
  .split("\n")
  .filter((n) => !n.endsWith("/"));
const prefix = "SignageStudio/";
const base = "resources/app/";
assert.equal(new Set(filelist.map((n) => n.toLowerCase())).size, filelist.length);
for (const file of filelist) {
  assert(file.startsWith(prefix));
  assert.doesNotMatch(
    file,
    /(?:\\|:|\/\.\.?\/|\/\.env|\.ai$|\.sqlite|accounts\.v1|\/\.npmrc|\/\.git\/|\/\.DS_Store|\/signage-ocr|default_app\.asar|\/node_modules\/(?:electron|axe-core|typescript|playwright-core|prettier|pdf-lib)\/|darwin-arm64)/i
  );
}
const read = (n) => raw("-p", zip, prefix + n);
// Historical screenshots can differ from those rebuilt from the current guide source.
const manualSHA256 = digest(read(base + "desktop/manual.html"));
assert.equal(manualSHA256, sha256 === verified.sha256 ? verified.manualSHA256 : digest(manualHtml()));
const installed = JSON.parse(read(base + "package.json"));
assert.equal(installed.version, pkg.version);
assert(!filelist.some((p) => p.includes("/dist/dev/") || p.endsWith("/key-providers.js")));
const api = read(base + "dist/src/desktop/providers.js").toString();
assert.doesNotMatch(api, /anthropic\.com|generativelanguage\.googleapis\.com|x-(goog-)?api-key/);
assert.doesNotMatch(read(base + "desktop/preload.cjs").toString(), /["']connect["']/);

assert.equal(installed.main, pkg.desktopMain);
const runtime = windowsRuntime();
const machine = (buffer) => {
  assert.equal(buffer.toString("ascii", 0, 2), "MZ");
  const pe = buffer.readUInt32LE(0x3c);
  assert.equal(buffer.readUInt32LE(pe), 0x4550);
  assert.equal(buffer.readUInt16LE(pe + 4), 0x8664);
};
function verifyExecutable() {
  const binary = read("SignageStudio.exe");
  machine(binary);
  return digest(binary);
}
const binary = verifyExecutable();
if (runtime.target) {
  assert.equal(binary, digest(raw("-p", runtime.target, "electron.exe")));
} else {
  // After cleanup, reuse only the executable digest measured against this exact pinned Electron archive.
  assert.equal(runtime.version, verified.electron);
  assert.equal(runtime.digest, verified.runtimeSHA256);
  assert.equal(binary, verified.executableSHA256);
}
const nodes = filelist
  .filter((n) => n.endsWith(".node"))
  .map((n) => n.slice(prefix.length))
  .sort();
assert.deepEqual(nodes, [
  base + "node_modules/@napi-rs/canvas-win32-x64-msvc/skia.win32-x64-msvc.node",
  base + "node_modules/@resvg/resvg-js-win32-x64-msvc/resvgjs.win32-x64-msvc.node",
]);
for (const n of nodes) machine(read(n));
const runner = read(base + ".work/mcp/illustrator-scripts/run-jsx.ps1").toString("utf8");
const bridge = read(base + ".work/mcp/dist/illustrator/bridge/com-adapter.js").toString("utf8");
assert.match(runner, /::GetActiveObject\('Illustrator\.Application'\)/);
assert.equal(runner.split(".DoJavaScriptFile(").length, 2);
assert.match(bridge, /-NoLaunch/);
assert.doesNotMatch(bridge + runner, /ExecutionPolicy|Bypass/i);
for (const n of [
  "LICENSE",
  "LICENSES.chromium.html",
  "locales/ko.pak",
  "resources/Studio.png",
  "resources/Third-Party.txt",
  base + pkg.desktopMain,
  base + "dist/src/illustrator/server.js",
  base + "desktop/preload.cjs",
  base + "desktop/delivery.js",
  base + "dist/src/subscription/integration.js",
  base + "dist/src/subscription/tools.js",
  base + "dist/src/subscription/exchange.js",
  base + "assets/fonts/Pretendard-ExtraBold.otf",
  base + "desktop/companion.js",
  base + "desktop/index.html",
  base + "jsx/selection.jsx",
  base + "jsx/confirm.jsx",
])
  assert(read(n).length > 0, n);
console.log(
  JSON.stringify(
    {
      zip: name,
      sha256,
      files: filelist.length,
      longestRelativePath: Math.max(...filelist.map((n) => n.length)),
      electron: runtime.version,
      runtimeSHA256: runtime.digest,
      executableSHA256: binary,
      manualSHA256,
      architecture: "AMD64",
      native: nodes.map((n) => basename(n)),
      developerKeyAdapters: false,
      policyBypass: false,
      COMCalls: 1,
      windowsExecuted: false,
      illustratorTested: false,
    },
    null,
    2
  )
);
