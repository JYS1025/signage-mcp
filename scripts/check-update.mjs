// Release-only compatibility test. It runs in a new temporary home with previously verified
// public kits, two pinned historical Git trees and programmatically drawn references.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { bundleKey, fileHash, root, scratch } from "./workspace.mjs";
import { learningCycle, request } from "./learning-cycle.mjs";
import { skillFixtures } from "./skill-fixtures.mjs";
import { update } from "./update.mjs";
import { learningTools, server } from "./chat-workspace.mjs";
import { pkg } from "./release.mjs";

const latest = pkg.learningVersion;
const historical = {
  "0.6.0": "d57d52de931b6974352e6f75fffb5aced18185fd",
  "0.7.0": "ba899958a595fecec58eeb8f77f1588e714e5627",
};
const target = "mac-arm64";
const home = scratch("signage-update-check");
const env = {
  HOME: home,
  USERPROFILE: home,
  PATH: process.env.PATH,
  LANG: "en_US.UTF-8",
  ILLUSTRATOR_AUTO_LAUNCH: "false",
  LOG_LEVEL: "error",
};
const read = (path) => readFileSync(path, "utf8");
function checked(version) {
  const proof = JSON.parse(read(join(root, "docs/evidence/chat/packages-" + version + ".json")))[target];
  const zip = join(root, "deliverables", proof.zip);
  assert.equal(fileHash(zip), proof.sha256);
  return { proof, zip };
}
function offlineDelivery() {
  const { proof, zip } = checked(latest);
  const url = "https://github.com/JYS1025/signage-mcp/releases/download/v" + latest + "/" + proof.zip;
  const release = {
    tag_name: "v" + latest,
    draft: false,
    prerelease: false,
    assets: [
      {
        name: proof.zip,
        browser_download_url: url,
        digest: "sha256:" + proof.sha256,
        state: "uploaded",
        size: proof.bytes,
      },
    ],
  };
  return {
    get: async (address) => {
      if (address === "https://api.github.com/repos/JYS1025/signage-mcp/releases/latest")
        return Buffer.from(JSON.stringify(release));
      if (
        address ===
        "https://raw.githubusercontent.com/JYS1025/signage-mcp/v" +
          latest +
          "/docs/evidence/chat/packages-" +
          latest +
          ".json"
      )
        return Buffer.from(JSON.stringify({ [target]: proof }));
      assert.equal(address, url);
      return readFileSync(zip);
    },
  };
}
async function prepare(version, source) {
  const parent = join(home, "간판 연습 " + version + (source ? " 소스" : " 압축"));
  const app = join(parent, "SignageMCP");
  mkdirSync(parent);
  if (source) {
    const base = join(parent, "signage-mcp");
    mkdirSync(base);
    // .gitattributes supplies the same CRLF instructions as a real checkout on both OSes.
    const archive = execFileSync(
      "git",
      [
        "archive",
        historical[version],
        "package.json",
        "scripts",
        "src",
        "docs",
        "assets",
        "jsx",
        "tsconfig.json",
        "tsconfig.chat.json",
      ],
      { cwd: root, maxBuffer: 32 * 1024 ** 2 }
    );
    execFileSync("tar", ["-xf", "-"], { cwd: base, env, input: archive });
    mkdirSync(join(base, ".work"));
    for (const f of ["node_modules", ".work/mcp"]) symlinkSync(join(root, f), join(base, f), "junction");
    cpSync(join(root, ".work/vision-v1"), join(base, ".work/vision-v1"), { recursive: true });
    execFileSync(process.execPath, [join(root, "node_modules/typescript/bin/tsc"), "-p", "tsconfig.chat.json"], {
      cwd: base,
      env,
    });
    const installer = await import(pathToFileURL(join(base, "scripts/setup-learning.mjs")).href);
    assert.equal((await installer.installLearning()).existing, false);
    assert.equal(await installer.verifyConnection(), 10);
  } else {
    const { zip } = checked(version);
    execFileSync("unzip", ["-qq", zip, "-d", parent], { env, cwd: home });
    execFileSync(join(app, "1-Connect.command"), [], { env, cwd: home });
  }
  return join(app, "Chat");
}
async function connect(chat, version) {
  const spec = JSON.parse(read(join(chat, ".mcp.json"))).mcpServers[server];
  const client = new Client({ name: "isolated-update", version: "1.0.0" });
  await client.connect(
    new StdioClientTransport({ ...spec, cwd: chat, env: { ...env, ...spec.env }, stderr: "ignore" })
  );
  assert.equal(client.getServerVersion().version, version);
  const { tools } = await client.listTools();
  const send = async (name, args) => {
    const result = await client.callTool({ name, arguments: args }, undefined, { timeout: 180000 });
    assert(!result.isError, result.content[0].text);
    return JSON.parse(result.content[0].text);
  };
  return { send, tools: tools.map((t) => t.name).sort(), close: () => client.close() };
}
async function seed(chat, version) {
  const library = join(dirname(chat), "References");
  const client = await connect(chat, version);
  try {
    const folder = join(library, "치과");
    skillFixtures(folder);
    const before = bundleKey(folder);
    const local = (args) => client.send("signage_local_skills", args);
    const { folder: guide } = await local({ action: "prepare", category: "dental_clinic", kind: "wall" });
    const pin = (file) => Number(/번호 (\d{6})/.exec(read(join(library, guide, file + ".txt")))[1]);
    assert.equal(
      (await local({ action: "study", code: pin("목록"), approved: [1, 2, 3, 4, 5, 6] })).stage,
      "candidate"
    );
    assert.equal(
      (await local({ action: "save", code: pin("후보"), keys: ["width", "tone"], visual: ["emphasis"] })).stage,
      "saved"
    );
    const cycle = await learningCycle({ root: library, guide, send: client.send });
    assert(cycle.withdrawalRestored);
    assert.equal(before, bundleKey(folder));
    return guide;
  } finally {
    await client.close();
  }
}
async function exercise(version, source, full, online) {
  const chat = await prepare(version, source);
  const app = dirname(chat),
    library = join(app, "References");
  const guide = full ? await seed(chat, version) : null;
  if (!guide) skillFixtures(join(library, "치과"), 1);
  const saved = bundleKey(library);
  const pointers = [chat, library].map((p) => lstatSync(p).ino);
  const node = source ? process.execPath : join(app, "engine/node");
  const helper = join(home, "update.mjs");
  if (online) {
    const response = await fetch(
      "https://raw.githubusercontent.com/JYS1025/signage-mcp/v" + latest + "/scripts/update.mjs",
      { redirect: "error", signal: AbortSignal.timeout(30000) }
    );
    assert.equal(response.status, 200);
    const script = Buffer.from(await response.arrayBuffer());
    assert(
      script.equals(readFileSync(join(root, "scripts/update.mjs"))),
      "배포된 업데이트 파일이 로컬 검증본과 다릅니다."
    );
    writeFileSync(helper, script, { mode: 0o600, flag: "wx" });
  }
  const bootstrap = (action) =>
    execFileSync(node, [online ? helper : join(root, "scripts/update.mjs"), "--" + action], {
      cwd: chat,
      encoding: "utf8",
      env,
      timeout: 520000,
    });
  assert.equal(JSON.parse(bootstrap("status")).version, version);
  const installed = online
    ? JSON.parse(bootstrap("install").split("\n")[0])
    : await update(chat, "install", undefined, offlineDelivery());
  assert.deepEqual(installed, {
    stage: "installed",
    previous: version,
    version: latest,
    tools: learningTools.length,
    restart: true,
  });
  assert.deepEqual(
    [chat, library].map((p) => lstatSync(p).ino),
    pointers
  );
  assert.equal(bundleKey(library), saved);
  assert.equal((await update(chat, "install", undefined, offlineDelivery())).stage, "current");
  const client = await connect(chat, latest);
  try {
    assert.deepEqual(client.tools, [...learningTools].sort());
    assert.deepEqual(await client.send("signage_update", { action: "status" }), {
      stage: "ready",
      version: latest,
      restart: false,
    });
    if (online) {
      assert.equal((await client.send("signage_update", { action: "check" })).stage, "current");
      assert.equal((await client.send("signage_update", { action: "install" })).stage, "current");
    }
    assert.equal(bundleKey(library), saved);
    if (guide) {
      await client.send("signage_plan_new", { form: request(5) });
      const out = await client.send("signage_memory", { action: "suggest", source: "draft", kind: "wall", guide });
      const proof = read(join(library, out.folder, "추천.txt"));
      assert.equal(out.stage, "suggestion");
      assert.match(proof, /비슷함 +정보 위계/);
      assert.match(proof, /상호 너비 +기준 .+현재 .+%/);
      assert.match(proof, /100% → 91%/);
      assert.equal(out.applied, false);
    }
  } finally {
    await client.close();
  }
  return {
    from: version,
    kind: source ? "source" : "zip",
    sameChat: true,
    unchangedReferences: true,
    tools: installed.tools,
    latestNoop: true,
    ...(full
      ? {
          syntheticDesigns: 6,
          savedMetrics: 2,
          visualRules: 1,
          accepted: 3,
          withdrawalPreserved: true,
          recheckedLogoPercent: 91,
          applied: false,
        }
      : {}),
  };
}
if (
  process.platform !== "darwin" ||
  process.arch !== "arm64" ||
  !(process.argv.length === 2 || (process.argv.length === 3 && process.argv[2] === "--published"))
)
  throw Error("Apple Silicon Mac에서 verify:update [--published]로 실행하세요.");
const online = process.argv[2] === "--published";
const results = [];
const cases = online
  ? [["0.6.0", true, true]]
  : [
      ["0.6.0", true, true],
      ["0.7.0", true, false],
      ["0.5.0", false, false],
      ["0.6.0", false, false],
      ["0.7.0", false, true],
    ];
for (const args of cases) results.push(await exercise(...args, online));
assert(!existsSync(join(home, "Signage-Illustrator")));
console.log(
  JSON.stringify(
    {
      to: latest,
      platform: target,
      delivery: online ? "github-release" : "verified-local-archives",
      realMCP: true,
      illustrator: false,
      customerData: false,
      results,
    },
    null,
    2
  )
);
