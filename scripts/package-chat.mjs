// Minimal external MCP server for the local desktop clients. No editor, account store or hosted API.
import { execFileSync } from "node:child_process";
import { closeSync, copyFileSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { archiveRelease, exec, file, installFiles, licenses, pkg, stageBuild, verifyTree } from "./release.mjs";
import { chatDocuments, chatRelease, instructions, nodeVersion } from "./chat-release.mjs";
import { fileHash } from "./workspace.mjs";

const windows = process.argv[2] === "--windows";
if (process.argv.length !== (windows ? 3 : 2) || process.platform !== "darwin" || process.arch !== "arm64")
  throw Error("Apple Silicon Mac에서 chat:pack 또는 chat:windows를 사용하세요.");
const { release, archive, digest, name: zipName } = chatRelease(windows);
const platform = windows ? "chat-windows" : "chat-mac";
const build = stageBuild(platform, windows, "tsconfig.chat.json");
const app = join(build, "SignageMCP"),
  base = join(app, "engine"),
  chat = join(app, "Chat");
mkdirSync(base, { recursive: true });
mkdirSync(chat);

// Extract only the verified runtime and its license.
const cached = process.env.SIGNAGE_NODE_ARCHIVES;
const source = resolve(cached || build, archive);
if (!cached)
  exec("curl", [
    "--proto",
    "=https",
    "--proto-redir",
    "=https",
    "-fsSL",
    "--retry",
    "2",
    "--max-time",
    "900",
    "-o",
    source,
    "https://nodejs.org/dist/v" + nodeVersion + "/" + archive,
  ]);
if (fileHash(source) !== digest) throw Error("Node.js 배포 파일 해시가 다릅니다.");
function extract(name, filename, mode) {
  const fd = openSync(join(base, filename), "wx", mode);
  try {
    execFileSync(windows ? "unzip" : "tar", [windows ? "-p" : "-xzOf", source, release + "/" + name], {
      stdio: ["ignore", fd, "inherit"],
    });
  } finally {
    closeSync(fd);
  }
}
extract(windows ? "node.exe" : "bin/node", windows ? "node.exe" : "node", 0o755);
extract("LICENSE", "LICENSE.node.txt", 0o644);
if (!windows) exec("codesign", ["--verify", "--strict", join(base, "node")]);

const includes = [
  "dist/src",
  "assets/fonts/OFL.txt",
  "assets/fonts/Pretendard-ExtraBold.otf",
  ...["inventory", "signage", "selection", "modify", "approve", "confirm", "start-document"].map(
    (s) => "jsx/" + s + ".jsx"
  ),
  ".work/mcp/illustrator-scripts",
  ".work/mcp/package.json",
  "vendor/Illustrator-MCP/LICENSE",
  ...["config", "design-engine", "illustrator/bridge", "schemas", "utils"].map((s) => ".work/mcp/dist/" + s),
];
const modules = installFiles(build, base, includes);
copyFileSync(join(modules, "pdfjs-dist/LICENSE"), join(base, "LICENSE-Apache-2.0.txt"));
for (const name of ["pdfjs-dist", "@napi-rs"]) rmSync(join(modules, name), { recursive: true });
const { name, chatVersion: version, type, imports } = pkg;
file(join(base, "package.json"), JSON.stringify({ name, version, type, imports, private: true }, null, 2) + "\n");
file(
  join(base, "Third-Party.txt"),
  licenses(modules, windows, [
    "Illustrator 간판 MCP · 외부 구성 요소",
    "Node.js " + nodeVersion + " · LICENSE.node.txt",
    "Illustrator-MCP MIT 651cd05 · vendor/Illustrator-MCP/LICENSE (경로와 단일 실행 패치 포함)",
    "Pretendard ExtraBold · assets/fonts/OFL.txt",
    "각 모듈의 고지는 node_modules 안의 해당 폴더를 참조하세요.",
    "brotli의 Google 코드 · node_modules/brotli/dec 및 LICENSE-Apache-2.0.txt",
    "",
  ])
);
copyFileSync("scripts/chat-workspace.mjs", join(base, "chat-workspace.mjs"));
file(join(app, "START.txt"), "\ufeff" + readFileSync("docs/CHAT_START.txt", "utf8"));
for (const [file, source] of Object.entries(chatDocuments)) copyFileSync(source, join(app, file));
const rules = readFileSync("docs/CHAT_RULES.md", "utf8");
for (const filename of instructions) file(join(chat, filename), rules);
if (windows) {
  file(
    join(app, "1-Connect.cmd"),
    [
      "@echo off",
      "setlocal",
      'set "NODE_OPTIONS="',
      'set "NODE_PATH="',
      '"%~dp0engine\\node.exe" "%~dp0engine\\chat-workspace.mjs" --portable',
      "set rc=%errorlevel%",
      "pause",
      "exit /b %rc%",
      "",
    ].join("\r\n")
  );
} else {
  writeFileSync(
    join(app, "1-Connect.command"),
    [
      "#!/bin/sh",
      "set -eu",
      'cd "$(dirname "$0")"',
      "unset NODE_OPTIONS NODE_PATH",
      "exec ./engine/node ./engine/chat-workspace.mjs --portable",
      "",
    ].join("\n"),
    { mode: 0o755, flag: "wx" }
  );
}
verifyTree(app);
console.log(JSON.stringify(archiveRelease(app, zipName, platform), null, 2));
