// Runs with the portable Node runtime too. No package manager or GUI is needed.
import { lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const server = "signage-illustrator";
export const tools = [
  "signage_status",
  "signage_selection",
  "signage_plan_edit",
  "signage_plan_new",
  "signage_apply",
  "signage_clear",
  "signage_references",
  "signage_study",
];
export const kitTools = [...tools, "signage_local_skills"];
export const learningTools = [...kitTools, "signage_memory", "signage_update"];
const here = fileURLToPath(import.meta.url);
const entry = "dist/src/illustrator/chat.js";
const info = (file) => lstatSync(file, { throwIfNoEntry: false });

// Absolute paths survive launches from subfolders and GUI apps with a minimal PATH.
export function chatConfigs(command, base, portable = false, learning = false) {
  const script = join(base, entry);
  for (const path of [command, script]) {
    if (!isAbsolute(path) || /[\x00-\x1f\x7f]|\$\{/.test(path) || !info(path)?.isFile())
      throw Error("실행 파일과 Illustrator 도구의 설치 경로를 확인하세요.");
  }
  const env = {
    ILLUSTRATOR_AUTO_LAUNCH: "false",
    LOG_LEVEL: "error",
  };
  const option = portable ? (learning ? "--learning" : "--references") : learning ? "--source-learning" : null;
  const stdio = { command, args: option ? [script, option] : [script], env };
  const timeout = learning ? 600 : 180;
  const json = (settings) =>
    JSON.stringify({ mcpServers: { [server]: { ...stdio, ...settings } } }, null, 2) + "\n";
  return {
    ".codex/config.toml": [
      `[mcp_servers.${server}]`,
      "command = " + JSON.stringify(command),
      "args = " + JSON.stringify(stdio.args),
      "startup_timeout_sec = 20",
      "tool_timeout_sec = " + timeout,
      "enabled_tools = " + JSON.stringify(learning ? learningTools : portable ? kitTools : tools),
      "",
      `[mcp_servers.${server}.env]`,
      ...Object.entries(env).map(([k, v]) => k + " = " + JSON.stringify(v)),
      "",
    ].join("\n"),
    ".mcp.json": json({ type: "stdio", timeout: timeout * 1000 }),
    ".agents/mcp_config.json": json({ timeoutSeconds: timeout }),
  };
}

// Keep worksheets and previews out of the project that the chat app opens.
export function prepareReferences(parent) {
  const library = join(realpathSync(parent), "References");
  for (const dir of [library, ...["치과", "학원", "병원", "매장"].map((label) => join(library, label))]) {
    if (!info(dir)) mkdirSync(dir, { mode: 0o700 });
    if (!info(dir)?.isDirectory())
      throw Error("References와 업종 폴더는 일반 폴더여야 합니다. 링크나 기존 파일을 확인하세요.");
  }
}

// A project may already contain settings for other tools. Refuse conflicts before writing anything.
export function setupChat(folder, configs) {
  if (!info(folder)?.isDirectory()) throw Error("채팅 폴더가 없거나 링크입니다.");
  const root = realpathSync(folder);
  const pending = [];
  for (const [name, value] of Object.entries(configs)) {
    if (![".codex/config.toml", ".mcp.json", ".agents/mcp_config.json"].includes(name))
      throw Error("알 수 없는 연결 설정 경로입니다.");
    const file = join(root, name);
    const dir = info(dirname(file));
    if (dir && !dir.isDirectory()) throw Error("설정 폴더가 링크이거나 파일입니다. " + name);
    const existing = info(file);
    if (!existing) pending.push({ file, value });
    else if (
      !existing.isFile() ||
      existing.size !== Buffer.byteLength(value) ||
      readFileSync(file, "utf8") !== value
    )
      throw Error("기존 설정을 보존했습니다. 다른 설정이 있는 파일을 확인하세요. " + name);
  }
  for (const { file, value } of pending) {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    if (!info(dirname(file))?.isDirectory()) throw Error("설정 폴더가 바뀌었습니다.");
    writeFileSync(file, value, { flag: "wx", mode: 0o600 });
  }
  return pending.length;
}

if (process.argv[1] && resolve(process.argv[1]) === here) {
  try {
    const portable = process.argv[2] === "--portable";
    const base = portable ? dirname(here) : dirname(dirname(here));
    const folder = portable ? join(dirname(base), "Chat") : base;
    const { name, version } = JSON.parse(readFileSync(join(base, "package.json"), "utf8"));
    if (process.argv.length !== (portable ? 3 : 2) || name !== "signage-agent")
      throw Error("Illustrator MCP 파일 위치를 확인해 주세요.");
    if (portable) prepareReferences(dirname(base));
    const learning = portable && version === "0.8.0";
    const changes = setupChat(folder, chatConfigs(process.execPath, base, portable, learning));
    console.log(changes ? "간판 도구 연결 준비 완료" : "간판 도구가 이미 준비되어 있습니다.");
    if (learning)
      console.log(version + " 학습판 · 다음부터는 같은 Chat에서 ‘간판 프로그램 업데이트해 줘’라고 하세요.");
    console.log("Codex, Claude Code 또는 Antigravity에서 이 폴더를 열어 주세요.\n" + folder);
    console.log(
      portable
        ? "새 채팅에서 FIRST.txt의 한 줄을 보내세요."
        : "첫 대화에서 ‘Illustrator 연결 상태를 확인하고 예제로만 연습해 줘’라고 입력하세요."
    );
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
