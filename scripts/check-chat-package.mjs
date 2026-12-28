// Unpack only a known release or a freshly produced project artifact inside an isolated test home.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { lstatSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve, basename, dirname } from "node:path";
import { fileHash, root, unchanged } from "./workspace.mjs";
import { chatDocuments, chatRelease, instructions, nodeVersion, kitDocs } from "./chat-release.mjs";
import { chatConfigs } from "./chat-workspace.mjs";
import { managedStamp } from "./update.mjs";

// The original 0.5.0 archives predate the two installation paths and the mobile guide.
const publishedGuides050 = {
  "GUIDE.pdf": "ffcf6d402610f09b7dffdb6b48ff0e5720f6608439a473f920bf92d7f754a499",
  "PHRASES.txt": "94d5589abd29580059c40cf9db45f6978567c5ad465c22062a92dff86d881f51",
  "START.txt": "391e5bdd73dac9fe3bfda228afdb8cf0bf58f9ce8c88719fc31586d2e57f4fe2",
};

export function inspectChat(home, windows, argument, learning = false) {
  const { target, name, version } = chatRelease(windows, learning);
  const published = join(root, "deliverables", name);
  const zip = resolve(argument ?? published);
  assert.equal(basename(zip), name);
  const sha256 = fileHash(zip);
  if (zip === published) {
    const evidence = JSON.parse(
      readFileSync(join(root, "docs/evidence/chat/packages-" + version + ".json"), "utf8")
    );
    assert.equal(evidence[target].sha256, sha256);
  } else {
    assert.equal(dirname(dirname(zip)), join(root, ".work/releases"));
    assert(unchanged(dirname(zip)));
  }
  assert.equal(readFileSync(zip + ".sha256", "utf8").trim(), sha256 + "  " + name);
  const dest = join(home, target + " 간판 시험");
  mkdirSync(dest);
  const paths = execFileSync("unzip", ["-Z1", zip], { encoding: "utf8", maxBuffer: 4 * 1024 ** 2 })
    .trim()
    .split("\n");
  for (const file of paths) {
    assert(file.startsWith("SignageMCP/"));
    assert.doesNotMatch(
      file,
      /(?:\\|:|\/\.\.?\/|\.sqlite|\.ai$|\.env|accounts\.v1|\.mcp\.json|mcp_config\.json|config\.toml|\/dist\/src\/(?:subscription|desktop|illustrator\/(?:client|server|portable)\.js)|\/node_modules\/(?:electron|typescript|playwright-core)\/)/i
    );
    if (!learning) assert.doesNotMatch(file, /\/node_modules\/(?:pdfjs-dist|@napi-rs)\//i);
  }
  assert.equal(new Set(paths.map((s) => s.toLowerCase())).size, paths.length);
  execFileSync("unzip", ["-qq", zip, "-d", dest]);
  const app = join(dest, "SignageMCP"),
    base = join(app, "engine"),
    chat = join(app, "Chat");
  const read = (file) => readFileSync(join(base, file), "utf8");
  for (const file of [
    "LICENSE.node.txt",
    "LICENSE-Apache-2.0.txt",
    "Third-Party.txt",
    "assets/fonts/OFL.txt",
    "vendor/Illustrator-MCP/LICENSE",
    "jsx/approve.jsx",
    "jsx/confirm.jsx",
    "jsx/selection.jsx",
    "jsx/start-document.jsx",
    "dist/src/illustrator/chat.js",
    "dist/src/catalog/chat.js",
    "dist/src/catalog/local-study.js",
    "dist/src/catalog/review-sheet.js",
  ])
    assert(read(file).length > 0);
  for (const file of readdirSync(app, { recursive: true })) assert(!lstatSync(join(app, file)).isSymbolicLink());
  for (const rel of readdirSync(join(base, "dist", "src"), { recursive: true })) {
    if (!rel.endsWith(".js")) continue;
    assert.doesNotMatch(
      read(join("dist", "src", rel)),
      /from ["']electron|BrowserWindow|\.\/desktop\/|\.\/subscription\/|api\.openai\.com|auth\.openai\.com|--subscription|--panel|\bfetch\s*\(/
    );
  }
  for (const file of readdirSync(join(base, "jsx")))
    assert.doesNotMatch(read(join("jsx", file)), /new Window\(|ScriptUI/);
  assert.match(read("jsx/approve.jsx"), /confirm\([\s\S]*?, true\) === true/);
  const { rules, start, learn } = kitDocs(learning);
  assert.equal(JSON.parse(read("package.json")).version, version);
  if (learn) {
    assert.equal(readFileSync(join(app, "LEARN.txt"), "utf8"), "\ufeff" + learn);
    for (const name of [
      "memory",
      "journal",
      "vision",
      "visual-study",
      "preferences",
      "guide",
      "revision",
      "ranker",
      "protocol",
    ])
      assert(read("dist/src/learning/" + name + ".js").length > 0);
  }
  if (zip === published && version === "0.5.0") {
    for (const [file, digest] of Object.entries(publishedGuides050))
      assert.equal(fileHash(join(app, file)), digest, file);
  } else {
    for (const [file, source] of Object.entries(chatDocuments))
      assert.equal(fileHash(join(app, file)), fileHash(join(root, source)), file);
    assert.equal(readFileSync(join(app, "START.txt"), "utf8"), "\ufeff" + start);
  }
  assert(!paths.some((p) => p.includes("/References/")));
  for (const file of instructions) assert.equal(readFileSync(join(chat, file), "utf8"), rules);
  if (learning) {
    assert.equal(fileHash(join(base, "update.mjs")), fileHash(join(root, "scripts/update.mjs")));
    assert.equal(
      readFileSync(join(app, ".signage-managed"), "utf8"),
      managedStamp(version, (n) => readFileSync(join(app, n)))
    );
    assert.match(rules, /signage_update/);
    for (const p of [
      "dist/src/catalog/artwork-reader.js",
      "dist/src/catalog/decode.js",
      "jsx/review-artwork.jsx",
      "node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs",
      "node_modules/pdfjs-dist/legacy/build/pdf.mjs",
      "node_modules/@napi-rs/canvas/package.json",
    ])
      assert(read(p).length > 0);
    assert.doesNotMatch(
      read("jsx/review-artwork.jsx"),
      /app\.open\(|\.close\(|\.save(?:As)?\(|\.activate\(|\.selection\s*=|setActiveArtboardIndex/
    );
    assert.doesNotMatch(rules, /code, keys만|0\.5\.0/);
    assert.match(rules, /시각 항목 visual/);
    for (const token of ["format=ai", "format=pdf", "format=illustrator", "상호 글꼴 font", "상호 자간 tracking"])
      assert(rules.includes(token), token);
    assert.match(start, /\.ai 사본으로 벽면 간판 검토표만/);
    assert.match(rules, /signage_memory/);
    assert.match(start, /LEARN\.txt/);
  }
  const nodes = paths.filter((file) => file.endsWith(".node"));
  assert.equal(nodes.length, learning ? 2 : 1);
  assert.equal(nodes.filter((n) => n.includes("/@resvg/")).length, 1);
  assert.equal(nodes.filter((n) => n.includes("/@napi-rs/canvas-")).length, learning ? 1 : 0);
  const runtime = join(base, windows ? "node.exe" : "node");
  if (zip !== published) assert(read("dist/src/catalog/layout-evidence.js").length > 0);
  const info = {
    zip: name,
    bytes: lstatSync(zip).size,
    sha256,
    files: paths.filter((p) => !p.endsWith("/")).length,
    nodeSHA256: fileHash(runtime),
    nodeVersion,
    executed: !windows,
  };
  if (windows) {
    for (const file of [runtime, ...nodes.map((n) => join(dest, n))]) {
      const pe = readFileSync(file);
      assert.equal(pe.toString("ascii", 0, 2), "MZ");
      const index = pe.readUInt32LE(60);
      assert.equal(pe.readUInt32LE(index), 0x4550);
      assert.equal(pe.readUInt16LE(index + 4), 0x8664);
    }
    for (const file of nodes) assert.match(file, /win32-x64-msvc/);
    assert.match(
      readFileSync(join(app, "1-Connect.cmd"), "utf8"),
      /node\.exe" "%~dp0engine\\chat-workspace\.mjs" --portable/
    );
    assert.match(read(".work/mcp/dist/illustrator/bridge/com-adapter.js"), /-NoLaunch/);
    const ps = read(".work/mcp/illustrator-scripts/run-jsx.ps1");
    assert.match(ps, /::GetActiveObject\('Illustrator.Application'\)/);
    assert.equal(ps.split(".DoJavaScriptFile(").length, 2);
    return { info, base };
  }
  for (const file of nodes) assert.match(file, /darwin-arm64/);
  execFileSync("codesign", ["--verify", "--strict", runtime]);
  const options = {
    env: { HOME: home, USERPROFILE: home, PATH: "/usr/bin:/bin", LANG: "en_US.UTF-8" },
    cwd: home,
    encoding: "utf8",
    timeout: 15000,
  };
  assert.equal(execFileSync(runtime, ["--version"], options).trim(), "v" + info.nodeVersion);
  const connect = () => execFileSync(join(app, "1-Connect.command"), [], options);
  assert.match(connect(), /준비 완료/);
  assert.match(connect(), /이미 준비/);
  for (const section of ["치과", "학원", "병원", "매장"])
    assert.deepEqual(readdirSync(join(app, "References", section)), []);
  for (const [file, contents] of Object.entries(chatConfigs(runtime, base, true, learning)))
    assert.equal(readFileSync(join(chat, file), "utf8"), contents);
  // Compile the shipped native scripts, without starting or contacting Illustrator.
  execFileSync(
    runtime,
    [
      "--input-type=module",
      "-e",
      `
  import {compose} from './dist/src/illustrator/script.js';
  import {training} from './dist/src/illustrator/training.js';
  import {nativeJob} from './dist/src/native.js';
  import {parseKorean,example} from './dist/src/brief.js';
  import {initialPlan} from './dist/src/design.js';
  const b=parseKorean(example);
  compose({op:'inspect',privatePanel:false},'check.json');
  ${learning ? "compose({op:'study',files:[]},'check.json');" : ""}
  compose({op:'copy',state:training().state,edits:[{key:'B',scale:105}],folder:'scratch',stamp:'test'},'check.json');
  compose({op:'create',job:nativeJob(b,initialPlan(b),'v001'),folder:'scratch',stamp:'test'},'check.json');
 `,
    ],
    { ...options, cwd: base }
  );
  return { info, chat, base, published: zip === published };
}
