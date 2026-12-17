import { randomUUID } from "node:crypto";
import {
  chmodSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join, resolve, isAbsolute } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { zipSync, strToU8 } from "fflate";
import { Resvg } from "@resvg/resvg-js";
import { parseExpressionAt, type ObjectExpression } from "acorn";
import { DeskError } from "../errors.js";
import { safeDir } from "../checkpoint.js";
import { names, serverId, help } from "../illustrator/session.js";
import { reviewHelp } from "./tools.js";
import type { ExternalHost } from "./exchange.js";

export const installationName = "signage-studio";
export function launchSpec(base: string, command: string, host: ExternalHost) {
  const script = join(base, "dist/src/illustrator/server.js");
  for (const file of [command, script]) {
    if (!isAbsolute(file) || /^[/\\]{2}/.test(file) || /[\u0000-\u001f]|\$\{|\/AppTranslocation\//i.test(file))
      throw new DeskError("간판공방을 로컬 응용 프로그램 폴더에 두고 다시 실행하세요.");
    if (!lstatSync(realpathSync(file)).isFile()) throw new DeskError("앱에서 도구를 찾을 수 없어요.");
  }
  return {
    command,
    args: [script, "--subscription", host],
    env: {
      ELECTRON_RUN_AS_NODE: "1",
      ILLUSTRATOR_AUTO_LAUNCH: "false",
      LOG_LEVEL: "error",
    },
  };
}
export type LaunchSpec = ReturnType<typeof launchSpec>;

// Claude supplies the Node runtime for the extension. The actual MCP process
// uses our packaged runtime so that the native canvas ABI is always consistent.
// No downloader, environment expansion, shell, dynamic code or credential file.
function launcher(spec: LaunchSpec) {
  return `"use strict";
const {spawn}=require("node:child_process");
const spec=${JSON.stringify(spec)};
const env={...spec.env};
for (const k of ["HOME","USER","USERPROFILE","LANG","LC_ALL","TMPDIR","TEMP","TMP","LOCALAPPDATA","APPDATA","SystemRoot","SYSTEMROOT","WINDIR","ProgramFiles","ProgramFiles(x86)","PATH","PATHEXT","ComSpec"]) {
  if(process.env[k])env[k]=process.env[k];
}
const child=spawn(spec.command,spec.args,{env,stdio:"inherit",windowsHide:true,shell:false});
for(const signal of ["SIGTERM","SIGINT"]) process.on(signal,()=>child.kill());
child.on("error",()=>{console.error("간판공방에서 Claude 확장을 다시 만들어 주세요.");process.exitCode=1;});
child.on("close",code=>{process.exitCode=code??1;});
`;
}

export function claudeBundle(base: string, executable: string) {
  const server = launchSpec(base, executable, "claude");
  const manifest = {
    manifest_version: "0.3",
    name: installationName,
    display_name: "간판공방",
    version: serverId.version,
    description: "간판공방에서 승인한 시안을 검토하고 Illustrator의 선택 항목을 복사본에서 조절합니다.",
    long_description:
      "이 컴퓨터에 둔 간판공방 앱이 필요합니다. 계정은 Claude Desktop에서 직접 사용합니다. 연결 문장의 요청 한 건만 읽을 수 있으며 실제 문서 작업은 Illustrator 안에서 다시 확인합니다. 원본을 닫거나 저장하지 않습니다.",
    author: { name: "간판공방" },
    icon: "icon.png",
    server: {
      type: "node",
      entry_point: "server/index.cjs",
      mcp_config: { command: "node", args: ["${__dirname}/server/index.cjs"] },
    },
    compatibility: { platforms: [process.platform] },
    tools: [
      ...names.map((name) => ({ name, description: help[name] })),
      ...Object.entries(reviewHelp).map(([name, description]) => ({ name, description })),
    ],
    tools_generated: false,
  };
  const logo = new Resvg(readFileSync(join(base, "desktop/mark.svg")), { fitTo: { mode: "width", value: 512 } })
    .render()
    .asPng();
  return Buffer.from(
    zipSync(
      {
        "manifest.json": strToU8(JSON.stringify(manifest, null, 2)),
        "server/index.cjs": strToU8(launcher(server)),
        "icon.png": logo,
        "LICENSE-Illustrator-MCP.txt": readFileSync(join(base, "vendor/Illustrator-MCP/LICENSE")),
        "README.md": strToU8(
          "간판공방에서 이 기기용으로 만든 확장입니다. 앱 경로가 들어 있으므로 외부로 공유하지 마세요. 앱을 옮겼다면 새로 생성하고 Claude Desktop에 다시 설치합니다.\n"
        ),
      },
      { level: 6 }
    )
  );
}
export function makeClaudeExtension(root: string, base: string, command: string) {
  const bundle = claudeBundle(base, command);
  const output = mkdtempSync(join(safeDir(root), "Claude-"));
  const file = join(output, installationName + ".mcpb");
  writeFileSync(file, bundle, { mode: 0o600, flag: "wx", flush: true });
  return file;
}

export const googlePath = (home: string) => join(home, ".gemini", "config", "mcp_config.json");
const invalidConfig = () =>
  new DeskError(
    "기존 Antigravity 설정을 안전하게 추가할 수 없어요. 원본은 그대로 두었습니다. 직접 전달을 선택하거나 설정의 도구 목록을 확인하세요."
  );
const conflict = () =>
  new DeskError("다른 간판공방 설정이 이미 있어요. Antigravity의 도구 목록에서 이전 연결을 먼저 확인해 주세요.");
const stale = () => new DeskError("Antigravity 설정이 바뀌었어요. 다시 확인해 주세요.");

// Accept plain JSON only. Insert one key, keeping existing bytes (even large
// numeric literals and whitespace) intact. No eval or parsing of executable JS.
function objectKeys(node: ObjectExpression) {
  const keys = new Map<string, (typeof node.properties)[number]>();
  for (const field of node.properties) {
    if (
      field.type !== "Property" ||
      field.key.type !== "Literal" ||
      typeof field.key.value !== "string" ||
      keys.has(field.key.value)
    )
      throw invalidConfig();
    keys.set(field.key.value, field);
  }
  return keys;
}
export function googleConfig(original: string, spec: LaunchSpec) {
  if (spec.args[2] !== "gemini") throw invalidConfig();
  const bom = original.startsWith("\uFEFF") ? "\uFEFF" : "";
  const raw = original.slice(bom.length);
  try {
    const tree = JSON.parse(raw);
    const root = parseExpressionAt(raw, 0, { ecmaVersion: 2022 });
    if (root.type !== "ObjectExpression") throw invalidConfig();
    const prev = objectKeys(root).get("mcpServers");
    const section = prev?.type === "Property" ? prev.value : root;
    if (section.type !== "ObjectExpression") throw invalidConfig();
    const entries = objectKeys(section);
    if (prev && entries.has(installationName)) {
      if (!isDeepStrictEqual(tree.mcpServers[installationName], spec)) throw conflict();
      return original;
    }
    const nl = raw.includes("\r\n") ? "\r\n" : "\n";
    const indent = prev ? "    " : "  ";
    const plus = prev ? { [installationName]: spec } : { mcpServers: { [installationName]: spec } };
    const lines = JSON.stringify(plus, null, 2)
      .split("\n")
      .slice(1, -1)
      .map((s) => indent + s.slice(2))
      .join(nl);
    const last = section.properties.at(-1);
    const pos = last?.end ?? section.start + 1;
    const gap = /^\s*\n/.test(raw.slice(pos)) ? "" : nl + indent.slice(2);
    const value = raw.slice(0, pos) + (last ? "," : "") + nl + lines + gap + raw.slice(pos);
    const check = JSON.parse(value);
    const expected = { ...tree, mcpServers: { ...tree.mcpServers, [installationName]: spec } };
    if (!isDeepStrictEqual(check, expected)) throw invalidConfig();
    return bom + value;
  } catch (err) {
    if (err instanceof DeskError) throw err;
    throw invalidConfig();
  }
}
function stat(file: string) {
  try {
    return lstatSync(file);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw err;
  }
}
function configDir(home: string) {
  let d = safeDir(home);
  for (const part of [".gemini", "config"]) {
    const p = join(d, part);
    if (!stat(p)) mkdirSync(p, { mode: 0o700 });
    const real = safeDir(p);
    if (resolve(p).normalize() !== real.normalize()) throw invalidConfig();
    d = real;
  }
  return d;
}
// Called only after a native opt-in confirmation. Never reads account tokens or
// auth settings. An existing file gets a byte-for-byte owner-only backup.
export function addAntigravity(home: string, spec: LaunchSpec) {
  try {
    const dir = configDir(home);
    const file = join(dir, "mcp_config.json");
    const original = stat(file);
    const secure = { flag: "wx", mode: 0o600, flush: true };
    if (!original) {
      const text = googleConfig("{}\n", spec);
      writeFileSync(file, text, secure);
      return { changed: true, backup: false };
    }
    if (
      original.isSymbolicLink() ||
      !original.isFile() ||
      original.nlink !== 1 ||
      original.size > 1024 * 1024 ||
      original.size === 0 ||
      !(original.mode & 0o200)
    )
      throw invalidConfig();
    const raw = readFileSync(file);
    const s = raw.toString("utf8");
    if (!raw.equals(Buffer.from(s))) throw invalidConfig();
    const next = googleConfig(s, spec);
    if (next === s) return { changed: false, backup: false };
    const nonce = randomUUID();
    const backup = join(dir, "mcp_config.before-signage-" + nonce + ".bak");
    const tmp = join(dir, ".signage-" + nonce + ".tmp");
    const untouched = () => {
      const info = stat(file);
      return (
        info &&
        info.isFile() &&
        info.nlink === 1 &&
        info.dev === original.dev &&
        info.ino === original.ino &&
        info.size === original.size &&
        info.mtimeMs === original.mtimeMs &&
        info.ctimeMs === original.ctimeMs &&
        realpathSync(dir) === dir &&
        readFileSync(file).equals(raw)
      );
    };
    if (!untouched()) throw stale();
    writeFileSync(backup, raw, secure);
    if (!readFileSync(backup).equals(raw)) throw invalidConfig();
    writeFileSync(tmp, next, secure);
    try {
      if (process.platform !== "win32") chmodSync(tmp, 0o600);
      if (!untouched()) throw stale();
      renameSync(tmp, file);
    } finally {
      if (stat(tmp)) unlinkSync(tmp);
    }
    return { changed: true, backup: true };
  } catch (err) {
    if (err instanceof DeskError) throw err;
    throw invalidConfig();
  }
}
