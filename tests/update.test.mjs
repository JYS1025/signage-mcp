import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join, dirname, basename } from "node:path";
import { zipSync } from "fflate";
import {
  archiveFilter,
  compareVersions,
  managedStamp,
  releaseInfo,
  update,
  publicError,
  recover,
} from "../scripts/update.mjs";
import { root, scratch, bundleKey } from "../scripts/workspace.mjs";
import { installLearning } from "../scripts/setup-learning.mjs";
import { learningTools } from "../scripts/chat-workspace.mjs";

const temporary = scratch("update-test");
const target = process.platform === "win32" ? "windows-x64" : "mac-arm64";
const exe = target === "windows-x64" ? "node.exe" : "node";
const hash = (d) => createHash("sha256").update(d).digest("hex");
const entry = "dist/src/illustrator/chat.js";
function write(path, bytes) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, bytes, { flag: "wx" });
}
async function setup() {
  const base = join(mkdtempSync(join(temporary, "test-")), "간판 수업 1", "signage-mcp");
  write(join(base, entry), "// Never execute this synthetic script.");
  write(join(base, "package.json"), JSON.stringify({ name: "signage-agent", learningVersion: "0.8.0" }));
  write(join(base, "scripts/chat-workspace.mjs"), readFileSync(join(root, "scripts/chat-workspace.mjs")));
  symlinkSync(join(root, "node_modules"), join(base, "node_modules"), "junction");
  const { chat } = await installLearning(base, async () => {});
  const app = dirname(chat);
  const library = join(app, "References");
  for (const file of [
    "치과/가상 자료.png",
    "검토-0001-0001/DesignSkills/예제/rules.json",
    "Memory/memory.sqlite",
    "Memory/memory.sqlite-wal",
    "Memory/memory.sqlite-shm",
  ])
    write(join(library, file), "synthetic only");
  const untouched = bundleKey(library);
  const identity = lstatSync(library);
  const chatId = lstatSync(chat).ino;
  const preserved = () => {
    assert.equal(lstatSync(chat).ino, chatId);
    assert.equal(lstatSync(library).ino, identity.ino);
    assert.equal(bundleKey(library), untouched);
  };
  return { base, app, chat, library, preserved };
}
function delivery(version = "0.9.0", change = {}) {
  const name = "SignageMCP-" + version + "-" + target + ".zip";
  const link = "https://github.com/JYS1025/signage-mcp/releases/download/v" + version + "/" + name;
  const data = Object.fromEntries(
    [
      "Chat/AGENTS.md",
      "Chat/GEMINI.md",
      "Chat/CLAUDE.md",
      "START.txt",
      "LEARN.txt",
      "FIRST.txt",
      "GUIDE.pdf",
      "GUIDE-mobile.pdf",
      "PHRASES.txt",
    ].map((n) => [n, Buffer.from("test " + n + " " + version)])
  );
  data[".signage-managed"] = Buffer.from(managedStamp(version, (k) => data[k]));
  const runtime = Buffer.from("non-executable synthetic runtime");
  const engine = {
    "package.json": Buffer.from(JSON.stringify({ name: "signage-agent", version, type: "module" })),
    "chat-workspace.mjs": readFileSync(join(root, "scripts/chat-workspace.mjs")),
    [entry]: Buffer.from("// test"),
    "jsx/review-artwork.jsx": Buffer.from("// test"),
    "update.mjs": Buffer.from("// test"),
    [exe]: runtime,
    "node_modules/fflate/index.js": readFileSync(join(root, "node_modules/fflate/lib/node.cjs")),
  };
  for (const [k, b] of Object.entries(engine)) data["engine/" + k] = b;
  Object.assign(data, change);
  const zip = zipSync(Object.fromEntries(Object.entries(data).map(([k, b]) => ["SignageMCP/" + k, b])));
  const proof = {
    zip: name,
    bytes: zip.length,
    sha256: hash(zip),
    nodeSHA256: hash(runtime),
    files: Object.keys(data).length,
  };
  const asset = {
    name,
    state: "uploaded",
    browser_download_url: link,
    size: zip.length,
    digest: "sha256:" + proof.sha256,
  };
  const api = { draft: false, prerelease: false, tag_name: "v" + version, assets: [asset] };
  const requests = [],
    probes = [];
  const deps = {
    system: () => target,
    verify: async (dir, v) => {
      probes.push(dir);
      assert.equal(v, version);
      return learningTools.length;
    },
    get: async (url, limit) => {
      requests.push(url);
      if (url === "https://api.github.com/repos/JYS1025/signage-mcp/releases/latest")
        return Buffer.from(JSON.stringify(api));
      if (
        url ===
        "https://raw.githubusercontent.com/JYS1025/signage-mcp/v" +
          version +
          "/docs/evidence/chat/packages-" +
          version +
          ".json"
      )
        return Buffer.from(JSON.stringify({ [target]: proof }));
      assert.equal(url, link);
      assert.equal(limit, zip.length);
      return zip;
    },
  };
  return { api, proof, asset, zip, requests, probes, deps };
}
test("정식 버전과 지정한 플랫폼의 공식 ZIP 한 개만 선택한다", () => {
  assert(compareVersions("0.10.0", "0.9.8") > 0);
  assert(compareVersions("1.0.0", "0.99.99") > 0);
  assert.equal(compareVersions("1.0.0", "1.0.0"), 0);
  for (const s of ["0.8", "0.8.0-beta", "1.02.1", "0.8.0/../../", "latest", 123])
    assert.throws(() => compareVersions(s, "0.8.0"));
  for (const mutate of [
    ({ api }) => (api.draft = true),
    ({ api }) => (api.prerelease = true),
    ({ api }) => (api.tag_name = "v0.9.0/other"),
    ({ api, asset }) => api.assets.push(asset),
    ({ asset }) => (asset.state = "open"),
    ({ asset }) => (asset.digest = "sha256:wrong"),
    ({ asset }) => (asset.size = 1024 ** 3),
    ({ asset }) => (asset.browser_download_url = "https://example.invalid/update.zip"),
  ]) {
    const d = delivery();
    mutate(d);
    assert.throws(() => releaseInfo(d.api, target));
  }
  assert.equal(publicError(Error("/secret/example")).includes("secret"), false);
});
test("경로 이탈, 숨겨진 설정과 개인 자료, 중복 이름, 비정상 압축 크기를 거부한다", () => {
  const entry = (name) => ({ name, originalSize: 2, compression: 8 });
  for (const file of [
    "..",
    "a/../b",
    "/absolute",
    "C:/bad",
    "file:stream",
    "x\\y",
    "References/치과",
    "CON.txt",
    "a.",
    "a/.git/name",
    ".env",
    "test.sqlite",
    "lpt1",
    ".codex/config.toml",
  ])
    assert.throws(() => archiveFilter()(entry("SignageMCP/engine/" + file)));
  for (const path of [
    "SignageMCP/References/test",
    "SignageMCP/Chat/.mcp.json",
    "other/engine/file",
    "SignageMCP/Chat/custom.md",
  ])
    assert.throws(() => archiveFilter()(entry(path)));
  const filter = archiveFilter();
  assert(filter(entry("SignageMCP/engine/regular.js")));
  assert.throws(() => filter(entry("SignageMCP/engine/REGULAR.js")));
  assert.throws(() => filter({ ...entry("SignageMCP/engine/large"), originalSize: 1024 ** 3 }));
});
test("상태 조회는 오프라인이고 확인·같은 버전·이전 버전은 변경과 배포본 다운로드가 없다", async () => {
  const { app, chat, base, preserved } = await setup();
  const key = bundleKey(app);
  for (const [action, v, result] of [
    ["status", "0.9.0", "ready"],
    ["check", "0.9.0", "available"],
    ["install", "0.8.0", "current"],
    ["install", "0.7.0", "current"],
  ]) {
    const d = delivery(v);
    const data = await update(chat, action, base, d.deps);
    assert.equal(data.stage, result);
    assert.equal(d.requests.length, action === "status" ? 0 : 1);
    assert.doesNotMatch(JSON.stringify(data), /치과|Memory|signage-mcp|sqlite|검토/);
    assert.equal(bundleKey(app), key);
  }
  await assert.rejects(update(chat, "remove", base));
  preserved();
});
test("같은 Chat·같은 자료실에 새 버전을 연결한 뒤 옛 세션은 재시작만 안내한다", async () => {
  const { app, chat, base, preserved } = await setup();
  const d = delivery();
  const result = await update(chat, "install", base, d.deps);
  assert.deepEqual(result, { stage: "installed", previous: "0.8.0", version: "0.9.0", tools: 11, restart: true });
  assert.equal(d.probes.length, 2);
  assert.equal(d.requests.length, 3);
  assert.equal((await update(chat, "install", base, d.deps)).stage, "restart");
  assert.equal(d.requests.length, 3);
  assert.equal((await update(chat, "status")).version, "0.9.0");
  assert(existsSync(join(base, entry)));
  assert(existsSync(join(app, ".signage-backup-0.9.0/previous/Chat/.codex/config.toml")));
  for (const p of [".agents/mcp_config.json", ".mcp.json", ".codex/config.toml"])
    assert.match(readFileSync(join(chat, p), "utf8"), /engine-0\.9\.0/);
  assert.equal((await update(chat, "install", undefined, d.deps)).stage, "current");
  preserved();
});
test("다운로드 중단, 체크섬·문서·실행 파일 불일치, 연결 전후 장애는 원래 상태로 복구한다", async () => {
  const { app, base, chat, preserved } = await setup();
  const original = bundleKey(app);
  for (const mode of ["offline", "checksum", "manifest", "runtime", "docs", "path", "before", "after"]) {
    const d = delivery(
      "0.9.0",
      mode === "docs"
        ? { "START.txt": Buffer.from("edited") }
        : mode === "path"
          ? { "../outside": Buffer.from("bad") }
          : {}
    );
    if (mode === "offline")
      d.deps.get = async () => {
        throw Error("offline");
      };
    if (mode === "checksum") d.zip[0] ^= 1;
    if (mode === "manifest") d.proof.sha256 = "b".repeat(64);
    if (mode === "runtime") d.proof.nodeSHA256 = "a".repeat(64);
    if (["before", "after"].includes(mode))
      d.deps.verify = async (p) => {
        const active = basename(p) === "engine-0.9.0";
        if (active === (mode === "after")) throw Error("health check");
        return 11;
      };
    await assert.rejects(update(chat, "install", base, d.deps));
    assert.equal(bundleKey(app), original, mode);
    preserved();
  }
});
test("변경된 안내·연결, 링크, 설치 중 편집 및 동시 실행으로 사용자 파일을 바꾸지 않는다", async () => {
  const { base, app, chat, library } = await setup();
  for (const kind of ["docs", "cfg", "link", "reference", "concurrent", "new"]) {
    const d = delivery();
    const file = join(chat, kind === "cfg" ? ".codex/config.toml" : "AGENTS.md");
    const original = readFileSync(file);
    if (kind === "docs" || kind === "cfg") writeFileSync(file, "edited");
    if (kind === "link" || kind === "reference") {
      const name = kind === "link" ? join(chat, ".agents") : library;
      renameSync(name, name + "-original");
      symlinkSync(name + "-original", name, "junction");
    }
    if (kind === "concurrent") write(join(app, ".signage-update.lock"), "busy");
    const orig = bundleKey(app);
    if (kind === "new")
      d.deps.verify = async () => {
        writeFileSync(file, "edited");
        return 11;
      };
    await assert.rejects(update(chat, "install", base, d.deps));
    if (kind === "new") assert.equal(readFileSync(file, "utf8"), "edited");
    else {
      assert.equal(bundleKey(app), orig);
      assert.equal(d.requests.length, 0);
    }
    if (kind === "docs" || kind === "cfg" || kind === "new") writeFileSync(file, original);
    if (kind === "link" || kind === "reference") {
      const name = kind === "link" ? join(chat, ".agents") : library;
      renameSync(name, join(dirname(app), "old-" + kind));
      renameSync(name + "-original", name);
    }
    if (kind === "concurrent") renameSync(join(app, ".signage-update.lock"), join(dirname(app), "finished"));
  }
});
test("정리 시 관리 중인 이전 버전 하나와 수정된 실행 폴더를 보관한다", async () => {
  for (const changed of [true, false]) {
    const { app, chat, base, preserved } = await setup();
    const previous = join(app, "engine-0.9.0");
    for (const v of ["0.9.0", "0.10.0", "0.11.0"]) {
      await update(chat, "install", undefined, delivery(v).deps);
      if (changed && v === "0.9.0") write(join(previous, "keep.txt"), "keep");
    }
    assert.equal(existsSync(previous), changed);
    assert(existsSync(join(app, "engine-0.10.0")));
    assert(existsSync(join(app, "engine-0.11.0")));
    assert(existsSync(join(base, entry)));
    preserved();
  }
});
test("중간에 연결 도구가 종료돼도 프로세스가 끝났을 때만 원래 설정을 복구한다", async () => {
  const { app, chat, base, preserved } = await setup();
  const key = bundleKey(chat);
  await update(chat, "install", base, delivery().deps);
  const stage = ".signage-stage-abcde0";
  const lock = join(app, ".signage-update.lock");
  renameSync(join(app, ".signage-backup-0.9.0"), join(app, stage));
  const owner = (pid) => JSON.stringify({ pid, stage, version: "0.9.0" });
  write(lock, owner(process.pid));
  assert.throws(() => recover(chat), /실행 중/);
  writeFileSync(lock, owner(2147483647));
  const changed = join(chat, "CLAUDE.md"),
    approved = readFileSync(changed);
  writeFileSync(changed, "edited");
  assert.throws(() => recover(chat));
  assert.equal(readFileSync(changed, "utf8"), "edited");
  writeFileSync(changed, approved);
  assert.equal(recover(chat).stage, "recovered");
  assert.equal(bundleKey(chat), key);
  assert.equal((await update(chat, "status")).version, "0.8.0");
  assert(!existsSync(lock));
  preserved();
});
test("첫 업데이트용 문장이 실제 파일의 버전·해시 및 허용된 실행 명령과 일치한다", () => {
  const read = (n) => readFileSync(join(root, n), "utf8").replaceAll("\r\n", "\n").trim();
  const prompt = read("docs/guides/업데이트문장.txt");
  const version = JSON.parse(read("package.json")).learningVersion;
  assert(read("docs/UPDATE.md").includes(prompt));
  assert(
    prompt.includes("https://raw.githubusercontent.com/JYS1025/signage-mcp/v" + version + "/scripts/update.mjs")
  );
  assert(prompt.includes("SHA-256 " + hash(readFileSync(join(root, "scripts/update.mjs")))));
  assert.match(prompt, /update\.mjs --install/);
  assert.doesNotMatch(prompt, /--recover|git pull/);
});
test("실제 HTTP 처리도 고정된 주소만 사용하고 인증·임의 리디렉션·비정상 응답을 차단한다", async (t) => {
  const { app, base, chat, preserved } = await setup();
  const original = bundleKey(app);
  const d = delivery();
  const calls = [];
  const metadata = "https://api.github.com/repos/JYS1025/signage-mcp/releases/latest";
  let mode = "redirect";
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    calls.push(String(url));
    assert.equal(opts.credentials, "omit");
    assert.equal(opts.redirect, "manual");
    assert.deepEqual(Object.keys(opts.headers), ["User-Agent"]);
    if (String(url) === metadata) return new Response(JSON.stringify(d.api));
    if (url.hostname === "raw.githubusercontent.com") return new Response(JSON.stringify({ [target]: d.proof }));
    assert.equal(String(url), d.asset.browser_download_url);
    if (mode === "redirect") return Response.redirect("https://example.invalid/untrusted");
    if (mode === "oversize") return new Response(new Uint8Array(d.zip.length + 1));
    if (mode === "wronghost")
      return Response.redirect("https://release-assets.githubusercontent.com.example.invalid/path");
    return new Response("bad", { status: 503 });
  });
  for (mode of ["redirect", "oversize", "wronghost", "http"]) {
    await assert.rejects(update(chat, "install", base, { system: () => target }));
    assert.equal(bundleKey(app), original);
  }
  assert.equal(calls.length, 12);
  preserved();
});
