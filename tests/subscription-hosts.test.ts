import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  rmSync,
  readFileSync,
  mkdirSync,
  readdirSync,
  writeFileSync,
  statSync,
  symlinkSync,
  linkSync,
} from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { unzipSync } from "fflate";
import { PNG } from "pngjs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import {
  launchSpec,
  addAntigravity,
  googlePath,
  googleConfig,
  installationName,
  makeClaudeExtension,
} from "../src/subscription/integration.js";
import { serverId } from "../src/illustrator/session.js";

const home = (t: TestContext) => {
  const dir = mkdtempSync(join(tmpdir(), "구독 앱 연결 "));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const google = launchSpec(process.cwd(), process.execPath, "gemini");
const use = async (dir: string, spec: { command: string; args: string[]; env?: Record<string, string> }) => {
  const client = new Client({ name: "offline-subscriber", version: "1" });
  try {
    await client.connect(
      new StdioClientTransport({
        command: spec.command,
        args: spec.args,
        cwd: dir,
        env: { HOME: dir, USERPROFILE: dir, ...spec.env },
        stderr: "ignore",
      })
    );
    assert.deepEqual(client.getServerVersion(), serverId);
    const tools = (await client.listTools()).tools;
    assert.equal(tools.length, 8);
    assert(tools.find((x) => x.name === "signage_request") && tools.find((x) => x.name === "signage_reply"));
    const out = await client.callTool({ name: "signage_selection", arguments: { practice: true } });
    assert(!out.isError);
    assert.doesNotMatch(JSON.stringify(out), /서울바른|02-0000-0000|\\.ai"|uuid":|base64/);
  } finally {
    await client.close();
  }
};
test("Claude 확장 생성기와 표준 Node 실행 항목이 패키지 안의 MCP에 연결되고 기존 파일을 보존한다", async (t) => {
  const dir = home(t);
  const file = makeClaudeExtension(dir, process.cwd(), process.execPath);
  assert.notEqual(file, makeClaudeExtension(dir, process.cwd(), process.execPath));
  const zip = unzipSync(readFileSync(file));
  assert.deepEqual(Object.keys(zip).sort(), [
    "LICENSE-Illustrator-MCP.txt",
    "README.md",
    "icon.png",
    "manifest.json",
    "server/index.cjs",
  ]);
  assert.equal(PNG.sync.read(Buffer.from(zip["icon.png"]!)).width, 512);
  const manifest = JSON.parse(Buffer.from(zip["manifest.json"]!).toString());
  assert.equal(manifest.server.type, "node");
  assert.equal(manifest.tools.length, 8);
  assert.equal(manifest.version, serverId.version);
  assert.equal(manifest.server.mcp_config.args[0], "${__dirname}/server/index.cjs");
  const p = join(dir, "server");
  mkdirSync(p);
  const command = Buffer.from(zip["server/index.cjs"]!);
  assert(!/api[_-]?key|oauth|bearer|powershell|https?:|^eval\(/im.test(command.toString()));
  writeFileSync(join(p, "index.cjs"), command, { flag: "wx" });
  await use(dir, { command: process.execPath, args: [join(p, "index.cjs")] });
});
test("Antigravity 설정은 승인한 전용 홈 아래에만 만들고 재설치 시 중복이나 불필요한 사본을 남기지 않는다", async (t) => {
  const dir = home(t);
  assert.deepEqual(addAntigravity(dir, google), { changed: true, backup: false });
  const target = googlePath(dir);
  const spec = JSON.parse(readFileSync(target, "utf8")).mcpServers[installationName];
  assert.deepEqual(spec, google);
  assert.deepEqual(spec.args.slice(1), ["--subscription", "gemini"]);
  assert.equal(spec.env.ILLUSTRATOR_AUTO_LAUNCH, "false");
  assert.deepEqual(addAntigravity(dir, google), { changed: false, backup: false });
  assert.deepEqual(readdirSync(dirname(target)), ["mcp_config.json"]);
  await use(dir, spec);
});
test("다른 서버, 큰 정수와 들여쓰기, UTF-8 BOM과 한글을 보존하며 백업본은 원본과 바이트까지 같다", (t) => {
  const dir = home(t),
    target = googlePath(dir);
  const piece = '"다른도구" : { "command": "테스트", "env":{"value":"합성"}, "id":9999999999999999999 }';
  const raw = '\uFEFF{\r\n  "mcpServers" : {\r\n    ' + piece + '\r\n  },\r\n  "x":true\r\n}\r\n';
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, raw, { flag: "wx" });
  assert.deepEqual(addAntigravity(dir, google), { changed: true, backup: true });
  const bak = join(dirname(target), readdirSync(dirname(target)).find((f) => f.endsWith(".bak"))!);
  assert.equal(readFileSync(bak, "utf8"), raw);
  if (process.platform !== "win32") assert.equal(statSync(bak).mode & 0o777, 0o600);
  const next = readFileSync(target, "utf8");
  assert(next.startsWith("\uFEFF") && next.includes(piece) && next.endsWith("\r\n"));
  assert.equal(next.replaceAll("\r\n", "").includes("\n"), false);
  assert.deepEqual(JSON.parse(next.slice(1)).mcpServers[installationName], google);
  assert.equal(googleConfig(next, google), next);
  assert.equal(JSON.parse(googleConfig('{"flag":"가"}', google)).flag, "가");
});
test("다른 설치, 잘못된 JSON, 중복 키와 링크는 거부하고 원본 설정을 건드리지 않는다", (t) => {
  const dir = home(t),
    target = googlePath(dir);
  const other = '{"mcpServers":{"signage-studio":{"command":"elsewhere"}}}';
  for (const s of [
    other,
    '{"mcpServers":{ "x":{},"x":{"command":"a"} }}',
    '{"mcpServers":5}',
    "{}{}",
    "[]",
    '{"mcpServers":{},"mcpServers":{}}',
    "//hi\n{}",
  ])
    assert.throws(() => googleConfig(s, google));
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, other, { flag: "wx" });
  assert.throws(() => addAntigravity(dir, google));
  assert.deepEqual(readdirSync(dirname(target)), ["mcp_config.json"]);
  assert.equal(readFileSync(target, "utf8"), other);
  const parent = home(t),
    to = googlePath(parent);
  mkdirSync(dirname(to), { recursive: true });
  const source = join(dir, "other.json");
  writeFileSync(source, "{}", { flag: "wx" });
  linkSync(source, to);
  assert.throws(() => addAntigravity(parent, google));
  if (process.platform !== "win32") {
    const d = home(t);
    symlinkSync(dirname(target), join(d, ".gemini"), "dir");
    assert.throws(() => addAntigravity(d, google));
    const u = home(t),
      name = googlePath(u);
    mkdirSync(dirname(name), { recursive: true });
    symlinkSync(source, name);
    assert.throws(() => addAntigravity(u, google));
  }
  assert.equal(readFileSync(source, "utf8"), "{}");
  assert.throws(() => launchSpec("relative", process.execPath, "claude"));
});
