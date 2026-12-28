// The single-file bootstrap also runs in a 0.5–0.7 Chat with its existing Node.
// No URL, file, command, version or token is accepted from the chat or the CLI.
import { createHash, randomUUID } from "node:crypto";
import {
  closeSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
  unlinkSync,
  readdirSync,
  mkdtempSync,
} from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repo = "JYS1025/signage-mcp";
const service = "signage-illustrator";
const latest = "https://api.github.com/repos/" + repo + "/releases/latest";
const control = ["Chat/.agents/mcp_config.json", "Chat/.mcp.json", "Chat/.codex/config.toml"];
const docs = [
  "Chat/AGENTS.md",
  "Chat/CLAUDE.md",
  "Chat/GEMINI.md",
  "START.txt",
  "LEARN.txt",
  "FIRST.txt",
  "GUIDE.pdf",
  "GUIDE-mobile.pdf",
  "PHRASES.txt",
];
const stamp = ".signage-managed";
const files = [...docs, stamp, ...control];
const exe = process.platform === "win32" ? "node.exe" : "node";
const entry = "dist/src/illustrator/chat.js";
const hash = (value) => createHash("sha256").update(value).digest("hex");
function fileHash(path, chunk = Buffer.allocUnsafe(256 * 1024)) {
  const h = createHash("sha256");
  const fd = openSync(path, "r");
  try {
    let n;
    while ((n = readSync(fd, chunk)) > 0) h.update(chunk.subarray(0, n));
    return h.digest("hex");
  } finally {
    closeSync(fd);
  }
}
const info = (file) => lstatSync(file, { throwIfNoEntry: false });
const privateFile = { flag: "wx", mode: 0o600 };
const versionPattern = /^(?:0|[1-9]\d{0,3})\.(?:0|[1-9]\d{0,3})\.(?:0|[1-9]\d{0,3})$/;
const digestPattern = /^[a-f0-9]{64}$/;
// Fingerprints of the original installer output, including the archived 0.5 ZIP.
// A user's edited instructions or configuration must never be replaced.
const legacy = {
  "0.5.0": {
    zip: "8af6629bb8c14cde819e242608e65f6bbae6150d68e520a8908b0b0cbf5f3ca1",
    workspace: "f7b3d5d95e0c3f5427a90ce9c6d7fc4e70a2d9da9df239803db16d84464174d5",
  },
  "0.6.0": {
    zip: "c6c92a88e3e938b677c10320d6768d484844683a15e965328a327cdcb7a8c445",
    source: "4ede074cf6cefbec83d68e1194fde8fdb084b714702d4b36f93b2f9bcae09afd",
    workspace: "51db5ba53b7478480ca3b8b62170ba4bc80637aeda59a9767bfb40307368bcfa",
  },
  "0.7.0": {
    zip: "067c1ba5b9e194d78271e04983c109fa044b238e87f761c5e03270ceae3b7d77",
    source: "8cdc32673735eb87c894cf5e41f62ac7717a093d2aca2e872a9ddc3779bf1e5d",
    workspace: "22e3855994a95d69e6610fe71bb6c93881873ad768e8737f6624875eb4e0ef30",
  },
};
class Stop extends Error {}
const conflict = "기존 설치와 설정이 다릅니다. 덮어쓰지 말고 설치 위치와 변경한 안내·연결 파일을 확인하세요.";
const invalid = "공식 배포 파일의 형식이나 검사값이 맞지 않습니다. 설치하지 않았습니다.";
function ensure(condition, message = conflict) {
  if (!condition) throw new Stop(message);
}
function ordinary(dir) {
  ensure(info(dir)?.isDirectory() && realpathSync(dir) === dir);
  return dir;
}
// Check each parent before reading a fixed relative name, including Windows junctions.
function read(root, name, optional = false) {
  let dir = ordinary(root);
  const parts = name.split("/");
  for (const part of parts.slice(0, -1)) dir = ordinary(join(dir, part));
  const path = join(dir, parts.at(-1));
  const stat = info(path);
  if (!stat && optional) return null;
  ensure(stat?.isFile() && stat.nlink === 1 && stat.size <= 8 * 1024 * 1024);
  return readFileSync(path);
}
const same = (a, b) => a === b || (a !== null && b !== null && a.equals(b));
function documentHash(contents) {
  return hash(
    docs
      .filter((k) => contents[k] != null)
      .map((k) => hash(contents[k]))
      .join("")
  );
}
export function managedStamp(version, readDoc) {
  const contents = Object.fromEntries(docs.map((k) => [k, readDoc(k)]));
  ensure(docs.every((k) => contents[k]?.length));
  return version + "\n" + documentHash(contents) + "\n";
}
function validateDocs(items, version, source) {
  const previous = legacy[version];
  if (previous) {
    ensure(items[stamp] === null && documentHash(items) === previous[source ? "source" : "zip"]);
    if (version === "0.5.0") ensure(!items["LEARN.txt"] && !items["FIRST.txt"] && !items["GUIDE-mobile.pdf"]);
  } else ensure(items[stamp]?.toString() === managedStamp(version, (k) => items[k]));
}
const snapshot = (app) => Object.fromEntries(files.map((k) => [k, read(app, k, true)]));
async function expectedConfigs(base, command, source, version) {
  const generator = source ? "scripts/chat-workspace.mjs" : "chat-workspace.mjs";
  const script = read(base, generator);
  if (legacy[version]) ensure(hash(script) === legacy[version].workspace);
  const { chatConfigs } = await import(pathToFileURL(join(base, generator)).href);
  const configs = chatConfigs(command, base, !source, version !== "0.5.0");
  return Object.fromEntries(control.map((k) => [k, Buffer.from(configs[k.slice(5)])]));
}
async function installation(chat) {
  ensure(basename(chat) === "Chat", "기존 SignageMCP 안의 Chat 폴더에서 실행하세요.");
  const app = ordinary(dirname(ordinary(chat)));
  ordinary(join(app, "References")); // root type only; never enumerate or open any personal data.
  const before = snapshot(app);
  const spec = JSON.parse(before["Chat/.mcp.json"]).mcpServers[service];
  const source = spec.args[1] === "--source-learning";
  const base = source ? join(dirname(app), "signage-mcp") : dirname(dirname(dirname(dirname(spec.args[0]))));
  ensure(
    source ||
      (dirname(base) === app && (basename(base) === "engine" || /^engine-\d+\.\d+\.\d+$/.test(basename(base))))
  );
  ordinary(base);
  ensure(spec.args[0] === join(base, entry));
  read(base, entry);
  if (source) {
    ensure(
      basename(app) === "SignageMCP" &&
        read(app, ".signage-source").toString() === hash(base.normalize("NFC")) + "\n"
    );
    ensure(basename(spec.command).toLowerCase() === exe);
  } else ensure(spec.command === join(base, exe));
  const pkg = JSON.parse(read(base, "package.json"));
  const version = source ? pkg.learningVersion : pkg.version;
  ensure(pkg.name === "signage-agent" && typeof version === "string" && versionPattern.test(version));
  if (!source && basename(base) !== "engine") ensure(basename(base) === "engine-" + version);
  validateDocs(before, version, source);
  const expected = await expectedConfigs(base, spec.command, source, version);
  ensure(control.every((k) => same(before[k], expected[k])));
  return { base, app, before, version };
}

export function compareVersions(a, b) {
  ensure(
    typeof a === "string" && typeof b === "string" && versionPattern.test(a) && versionPattern.test(b),
    invalid
  );
  return (
    a
      .split(".")
      .map((n, i) => Number(n) - Number(b.split(".")[i]))
      .find((d) => d !== 0) ?? 0
  );
}

function platform() {
  if (process.platform === "darwin" && process.arch === "arm64") return "mac-arm64";
  if (process.platform === "win32" && process.arch === "x64") return "windows-x64";
  throw new Stop("자동 업데이트는 Apple Silicon 맥과 Windows x64에서 지원합니다.");
}

// No credentials or session cookies. Metadata cannot supply alternate hosts, paths or filenames.
async function download(url, limit, signal) {
  let current = new URL(url);
  for (let i = 0; i <= 2; i++) {
    const response = await fetch(current, {
      redirect: "manual",
      credentials: "omit",
      signal,
      headers: { "User-Agent": "SignageMCP-Updater" },
    });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      await response.body?.cancel();
      ensure(current.hostname === "github.com" && response.headers.has("location"), invalid);
      current = new URL(response.headers.get("location"), current);
      ensure(
        ["https://release-assets.githubusercontent.com", "https://objects.githubusercontent.com"].includes(
          current.origin
        ) &&
          !current.username &&
          !current.password,
        invalid
      );
      continue;
    }
    ensure(
      response.ok && response.body && Number(response.headers.get("content-length")) <= limit,
      "GitHub에서 배포 파일을 확인하지 못했습니다. 인터넷 연결이나 이용 제한을 확인하세요."
    );
    let used = 0;
    const chunks = [];
    for await (const chunk of response.body) {
      used += chunk.length;
      ensure(used <= limit, invalid);
      chunks.push(chunk);
    }
    return Buffer.concat(chunks, used);
  }
  throw new Stop(invalid);
}
export function releaseInfo(release, target) {
  const tag = release?.tag_name;
  ensure(
    typeof tag === "string" &&
      tag.startsWith("v") &&
      versionPattern.test(tag.slice(1)) &&
      release.draft === false &&
      release.prerelease === false &&
      Array.isArray(release.assets),
    invalid
  );
  const version = tag.slice(1),
    name = "SignageMCP-" + version + "-" + target + ".zip";
  const url = "https://github.com/" + repo + "/releases/download/" + tag + "/" + name;
  const choice = release.assets.filter((asset) => asset.name === name);
  const item = choice[0];
  ensure(
    choice.length === 1 &&
      item.state === "uploaded" &&
      item.browser_download_url === url &&
      Number.isSafeInteger(item.size) &&
      item.size > 0 &&
      item.size <= 220 * 1024 ** 2 &&
      /^sha256:[a-f0-9]{64}$/.test(item.digest),
    invalid
  );
  const manifest =
    "https://raw.githubusercontent.com/" + repo + "/" + tag + "/docs/evidence/chat/packages-" + version + ".json";
  return { version, name, url, manifest, bytes: item.size, sha256: item.digest.slice(7), target };
}

export function archiveFilter() {
  const seen = new Set();
  let size = 0;
  return ({ name, originalSize, compression }) => {
    const dir = name.endsWith("/");
    const parts = (dir ? name.slice(0, -1) : name).split("/");
    const key = parts.join("/").toLowerCase();
    ensure(
      parts[0] === "SignageMCP" &&
        parts.every(
          (part) =>
            /^[\w@+.()~-]+$/.test(part) &&
            !part.endsWith(".") &&
            !/^(?:com\d|lpt\d|aux|prn|con|nul)(?:\.|$)/i.test(part)
        ),
      invalid
    );
    ensure(
      !seen.has(key) &&
        seen.size < 12000 &&
        !/(^|\/)(?:references|\.codex|\.agents|\.mcp\.json|\.git|\.env)(\/|$)|\.(?:ai|sqlite[^/]*)$/i.test(key),
      invalid
    );
    seen.add(key);
    ensure(
      [0, 8].includes(compression) &&
        Number.isSafeInteger(originalSize) &&
        originalSize >= 0 &&
        originalSize <= 150 * 1024 ** 2,
      invalid
    );
    size += originalSize;
    ensure(size <= 550 * 1024 ** 2, invalid);
    const rel = parts.slice(1).join("/");
    if (dir) ensure(!rel || rel === "Chat" || rel === "engine" || rel.startsWith("engine/"), invalid);
    else
      ensure(
        rel.startsWith("engine/") ||
          docs.includes(rel) ||
          [stamp, "1-Connect.cmd", "1-Connect.command"].includes(rel),
        invalid
      );
    return !dir;
  };
}
function stageArchive(zip, proof, base, stage, version) {
  const { unzipSync } = createRequire(import.meta.url)(join(base, "node_modules/fflate"));
  const unpacked = unzipSync(zip, { filter: archiveFilter() });
  ensure(Object.keys(unpacked).length === proof.files, invalid);
  const engine = join(stage, "engine");
  const items = {};
  for (const [name, data] of Object.entries(unpacked)) {
    const rel = name.slice("SignageMCP/".length);
    if (rel.startsWith("engine/")) {
      const file = join(stage, rel);
      mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
      // Only regular files in a newly created staging tree, never archive links or file modes.
      writeFileSync(file, data, { ...privateFile, mode: rel === "engine/" + exe ? 0o700 : 0o600 });
    } else if (docs.includes(rel) || rel === stamp) items[rel] = Buffer.from(data);
  }
  validateDocs(items, version, false);
  const pkg = JSON.parse(read(engine, "package.json"));
  ensure(
    pkg.name === "signage-agent" && pkg.version === version && fileHash(join(engine, exe)) === proof.nodeSHA256,
    invalid
  );
  for (const file of [entry, "chat-workspace.mjs", "update.mjs", "jsx/review-artwork.jsx"]) read(engine, file);
  return { engine, items };
}

// Launch only the verified package. Do not forward account credentials, call Illustrator or open a reference.
async function probe(base, version) {
  const load = createRequire(import.meta.url);
  const sdk = join(base, "node_modules/@modelcontextprotocol/sdk/dist/cjs/client");
  const { Client } = load(join(sdk, "index.js"));
  const { StdioClientTransport } = load(join(sdk, "stdio.js"));
  const client = new Client({ name: "signage-update-verification", version: "1.0.0" });
  try {
    const transport = new StdioClientTransport({
      command: join(base, exe),
      args: [join(base, entry), "--learning"],
      cwd: base,
      env: { ILLUSTRATOR_AUTO_LAUNCH: "false", LOG_LEVEL: "error" },
      stderr: "ignore",
    });
    await client.connect(transport, { timeout: 20000 });
    const { tools } = await client.listTools(undefined, { timeout: 10000 });
    const { learningTools } = await import(pathToFileURL(join(base, "chat-workspace.mjs")).href);
    const modes = tools.find((t) => t.name === "signage_local_skills")?.inputSchema.properties?.format?.enum;
    ensure(
      client.getServerVersion()?.version === version &&
        tools.length >= 11 &&
        JSON.stringify(tools.map((t) => t.name).sort()) === JSON.stringify([...learningTools].sort()) &&
        ["signage_memory", "signage_update", "signage_apply"].every((t) => learningTools.includes(t)) &&
        ["png", "ai", "pdf", "illustrator"].every((m) => modes?.includes(m)),
      invalid
    );
    return tools.length;
  } finally {
    await client.close();
  }
}

// All writes to an existing installation use this fixed list. A user edit during the download
// or a failed health check cannot result in copying an entire tree over the application.
function replace(app, name, from, to) {
  if (same(from, to)) return;
  const file = join(app, name);
  ensure(same(read(app, name, true), from));
  if (to === null) {
    unlinkSync(file);
    return;
  }
  const tmp = file + "." + randomUUID() + ".tmp";
  writeFileSync(tmp, to, privateFile);
  try {
    ensure(same(read(app, name, true), from));
    renameSync(tmp, file);
  } finally {
    if (info(tmp)) unlinkSync(tmp);
  }
}
function matches(app, expected) {
  const actual = snapshot(app);
  return files.every((k) => same(actual[k], expected[k]));
}
function fingerprint(dir) {
  const lines = [];
  const chunk = Buffer.allocUnsafe(256 * 1024);
  function visit(folder) {
    for (const name of readdirSync(folder).sort()) {
      ensure(!/^(?:references|\.git|\.env.*)$|\.(?:ai|ait|sqlite[^/]*)$/i.test(name));
      const p = join(folder, name);
      const stat = info(p);
      ensure(stat?.isDirectory() || (stat?.isFile() && stat.nlink === 1));
      const key = p.slice(dir.length).replaceAll("\\", "/");
      if (stat.isDirectory()) {
        lines.push([key]);
        visit(p);
      } else lines.push([key, fileHash(p, chunk)]);
    }
  }
  visit(ordinary(dir));
  return hash(JSON.stringify(lines));
}
// A single local journal covers a torn publication. The legacy checkout or ZIP engine is never deleted.
function writeJournal(stage, before, after, version) {
  const saved = join(stage, "previous");
  mkdirSync(saved, { mode: 0o700 });
  for (const k of files) {
    if (before[k] === null) continue;
    const f = join(saved, k);
    mkdirSync(dirname(f), { recursive: true, mode: 0o700 });
    writeFileSync(f, before[k], privateFile);
  }
  const digests = (contents) => files.map((k) => (contents[k] === null ? null : hash(contents[k])));
  const data = JSON.stringify({ version, old: digests(before), next: digests(after) });
  writeFileSync(join(stage, "journal.json"), data, privateFile);
}
function restore(app, stage) {
  const file = read(stage, "journal.json");
  const { old, next } = JSON.parse(file);
  const saved = snapshot(join(stage, "previous"));
  const current = snapshot(app);
  for (const [i, k] of files.entries()) {
    ensure((saved[k] === null ? null : hash(saved[k])) === old[i]);
    ensure(same(current[k], saved[k]) || (current[k] !== null && hash(current[k]) === next[i]));
  }
  for (const k of [...files].reverse()) replace(app, k, current[k], saved[k]);
  ensure(matches(app, saved));
}

async function publish(current, release, stage, engine, items, verify) {
  const { before, app } = current;
  const { version } = release;
  const dest = join(app, "engine-" + version);
  ensure(matches(app, before));
  ensure(!info(dest), "같은 버전의 실행 폴더가 이미 있습니다. 원래 폴더를 덮어쓰지 않았습니다.");
  await verify(engine, version);
  ensure(!info(dest));
  renameSync(engine, dest);
  let writing = false;
  try {
    const configs = await expectedConfigs(dest, join(dest, exe), false, version);
    const after = { ...items, ...configs };
    writeJournal(stage, before, after, version);
    ensure(matches(app, before));
    writing = true;
    for (const k of files) replace(app, k, before[k], after[k]);
    const active = await installation(join(app, "Chat"));
    ensure(active.base === dest && active.version === version);
    const tools = await verify(dest, version);
    ensure(matches(app, after));
    return { stage: "installed", previous: current.version, version, tools, restart: true };
  } catch (error) {
    if (writing) {
      try {
        restore(app, stage);
      } catch {
        throw new Recovery();
      }
    }
    renameSync(dest, engine);
    throw error;
  }
}
class Recovery extends Stop {
  constructor() {
    super(
      "업데이트 중 설정이 바뀌어 중단했습니다. 원래 프로그램과 복구 자료를 보존했습니다. 설치를 반복하지 마세요."
    );
  }
}

const lockFile = ".signage-update.lock";
const backupName = (version) => ".signage-backup-" + version;
function checkDirectory(path, stat) {
  const now = info(path);
  return now?.isDirectory() && now.dev === stat.dev && now.ino === stat.ino && realpathSync(path) === path;
}
function cleanupOldProgram(current) {
  // Keep the original installation and one previous managed program. Never scan the app
  // or delete an engine unless its entire tree matches a receipt made on this machine.
  if (basename(current.base) !== "engine-" + current.version) return;
  const { app } = current;
  const receipt = join(app, backupName(current.version));
  if (!info(receipt)) return;
  try {
    const name = read(receipt, "prior-engine.txt").toString();
    if (
      !name.startsWith("engine-") ||
      !versionPattern.test(name.slice(7)) ||
      compareVersions(name.slice(7), current.version) >= 0
    )
      return;
    const old = join(app, name);
    if (!info(old)) return;
    const digest = read(join(app, backupName(name.slice(7))), "runtime.sha256").toString();
    const stat = info(old);
    if (!digestPattern.test(digest) || fingerprint(old) !== digest || !checkDirectory(old, stat)) return;
    rmSync(old, { recursive: true });
  } catch {
    /* Modified or still open on Windows: prefer leaving it in place. */
  }
}

async function install(current, release, get, verify, signal) {
  const { app, base } = current;
  const { version, manifest, bytes, sha256, name, url } = release;
  const backup = join(app, backupName(version));
  const lock = join(app, lockFile);
  ensure(
    !info(backup) && !info(join(app, "engine-" + version)),
    "같은 버전의 설치 폴더가 있습니다. 기존 파일은 보존했습니다."
  );
  const stage = mkdtempSync(join(app, ".signage-stage-"));
  const identity = info(stage);
  const owner = JSON.stringify({ pid: process.pid, stage: basename(stage), version });
  let locked = false,
    retain = false;
  try {
    try {
      writeFileSync(lock, owner, privateFile);
      locked = true;
    } catch {
      throw new Stop("이미 업데이트 중이거나 이전 업데이트가 중단됐습니다. 실행 중인 작업을 확인하세요.");
    }
    const proof = JSON.parse(await get(manifest, 65536, signal))[release.target];
    ensure(
      proof?.zip === name &&
        proof.bytes === bytes &&
        proof.sha256 === sha256 &&
        digestPattern.test(proof.nodeSHA256) &&
        Number.isSafeInteger(proof.files),
      invalid
    );
    const zip = await get(url, bytes, signal);
    ensure(zip.length === bytes && hash(zip) === sha256, invalid);
    ensure(checkDirectory(stage, identity));
    const { engine, items } = stageArchive(zip, proof, base, stage, version);
    writeFileSync(join(stage, "runtime.sha256"), fingerprint(engine), privateFile);
    writeFileSync(join(stage, "prior-engine.txt"), basename(base), privateFile);
    const result = await publish(current, release, stage, engine, items, verify);
    // Even if the OS interrupts this last rename, retain the journal and the previous program.
    retain = true;
    ensure(!info(backup));
    renameSync(stage, backup);
    retain = false;
    cleanupOldProgram(current);
    return result;
  } catch (err) {
    if (err instanceof Recovery || retain) {
      retain = true;
      throw new Recovery();
    }
    throw err;
  } finally {
    if (!retain) {
      if (locked && read(app, lockFile, true)?.toString() === owner) unlinkSync(lock);
      if (checkDirectory(stage, identity)) rmSync(stage, { recursive: true, force: true, maxRetries: 2 });
    }
  }
}

// Recovery is a separate explicit maintenance action. Never guess that a slow update died.
export function recover(chat) {
  const app = dirname(ordinary(chat));
  ensure(basename(chat) === "Chat");
  const owned = read(app, lockFile);
  const { pid, stage, version } = JSON.parse(owned);
  ensure(
    Number.isSafeInteger(pid) &&
      pid > 0 &&
      /^\.signage-stage-[a-zA-Z0-9]{6}$/.test(stage) &&
      versionPattern.test(version)
  );
  try {
    process.kill(pid, 0);
    throw new Stop("업데이트가 아직 실행 중입니다.");
  } catch (err) {
    if (err.code !== "ESRCH") throw err;
  }
  const temp = join(app, stage),
    backup = join(app, backupName(version)),
    dest = join(app, "engine-" + version);
  if (info(temp)) {
    ordinary(temp);
    ensure(!info(backup));
    if (info(join(temp, "journal.json"))) restore(app, temp);
    if (info(dest)) {
      ensure(fingerprint(dest) === read(temp, "runtime.sha256").toString() && !info(join(temp, "engine")));
      renameSync(dest, join(temp, "engine"));
    }
    // Retain interrupted data for manual inspection. It never replaces a user's folder.
  } else {
    ensure(
      read(backup, "journal.json") &&
        read(app, stamp)
          .toString()
          .startsWith(version + "\n")
    );
  }
  ensure(same(owned, read(app, lockFile)));
  unlinkSync(join(app, lockFile));
  return { stage: "recovered", restart: true };
}

// Dependencies are injected only by isolated tests, never via MCP, CLI or environment variables.
export async function update(chat, action, running, { get = download, verify = probe, system = platform } = {}) {
  ensure(["status", "check", "install"].includes(action));
  const current = await installation(chat);
  const { version, base } = current;
  if (running && running !== base) return { stage: "restart", version, restart: true };
  if (action === "status") return { stage: "ready", version, restart: false };
  ensure(
    !info(join(current.app, lockFile)),
    "다른 업데이트가 진행 중이거나 중단됐습니다. 진행 중인 작업부터 확인하세요."
  );
  const target = system();
  const signal = AbortSignal.timeout(480000);
  const release = releaseInfo(JSON.parse(await get(latest, 1024 * 1024, signal)), target);
  if (compareVersions(release.version, version) <= 0) return { stage: "current", version, restart: false };
  if (action === "check")
    return { stage: "available", version, latest: release.version, bytes: release.bytes, restart: false };
  return install(current, release, get, verify, signal);
}
export function publicError(error) {
  if (error instanceof Stop) return error.message;
  if (error.code === "ENOSPC") return "저장 공간이 부족합니다. 기존 프로그램과 자료는 그대로 두세요.";
  if (["EPERM", "EACCES", "EBUSY"].includes(error.code))
    return "설치 폴더를 사용할 수 없습니다. 권한 또는 다른 프로그램의 사용 여부를 확인하세요.";
  if (error.cause?.code || error.name === "TimeoutError")
    return "GitHub 배포본에 연결하지 못했습니다. 연결 상태를 확인하세요.";
  return "업데이트 검증을 완료하지 못했습니다. 기존 자료를 그대로 두고 설치 상태를 확인하세요.";
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const arg = process.argv[2];
    ensure(
      process.argv.length === 3 && ["--check", "--install", "--status", "--recover"].includes(arg),
      "기존 Chat에서 --check 또는 --install로 실행하세요."
    );
    const here = realpathSync(".");
    const result = arg === "--recover" ? recover(here) : await update(here, arg.slice(2));
    console.log(JSON.stringify(result));
    if (result.restart)
      console.log("코덱스를 완전히 종료했다가 같은 Chat 폴더를 열고 새 채팅에서 버전을 확인하세요.");
  } catch (err) {
    console.error(publicError(err));
    process.exitCode = 1;
  }
}
