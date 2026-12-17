import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { root, scratch, upstream, workDir } from "./workspace.mjs";

const vendor = join(root, upstream.path);
if (realpathSync(".") !== root) throw Error("프로젝트 루트에서 실행해 주세요.");
const work = workDir();
const dist = join(work, "mcp");
const { sha } = upstream;
const git = (...args) => execFileSync("git", args, { cwd: vendor, encoding: "utf8" }).trim();
function run(cwd, ...args) {
  const pnpm = process.env.npm_execpath;
  if (!pnpm || !/pnpm/i.test(pnpm)) throw Error("corepack pnpm run setup 명령을 사용해 주세요.");
  execFileSync(process.execPath, [pnpm, ...args], {
    cwd,
    stdio: "inherit",
    env: { ...process.env, ILLUSTRATOR_ADAPTER: "mock", ILLUSTRATOR_AUTO_LAUNCH: "false", LOG_LEVEL: "error" },
  });
}
function owned(dir) {
  const id = join(dir, ".build-id");
  if (!lstatSync(dir).isDirectory() || !lstatSync(id).isFile() || readFileSync(id, "utf8") !== sha) {
    throw Error("자동 생성된 빌드 폴더인지 확인할 수 없습니다.");
  }
}
// Preserve unexpected files or edits, even inside the generated MCP tree.
// pnpm owns node_modules. Everything else must have an identical replacement.
function replaced(oldDir, installed, top = true) {
  return readdirSync(oldDir, { withFileTypes: true }).every((entry) => {
    if (top && entry.name === "node_modules" && entry.isDirectory()) return true;
    const old = join(oldDir, entry.name);
    const current = join(installed, entry.name);
    const info = lstatSync(current, { throwIfNoEntry: false });
    if (entry.isDirectory()) return info?.isDirectory() && replaced(old, current, false);
    return entry.isFile() && info?.isFile() && readFileSync(old).equals(readFileSync(current));
  });
}
if (
  !existsSync(join(vendor, ".git")) ||
  git("rev-parse", "HEAD") !== sha ||
  git("status", "--porcelain", "--untracked-files=no")
) {
  throw Error("고정된 원본이 필요합니다. git submodule update --init 후 변경 여부를 점검하세요.");
}
if (process.argv[2] === "--test") {
  owned(dist);
  run(dist, "test");
} else {
  // Only copy tracked sources. Existing .env, user output and dependencies never travel with the build.
  const staging = scratch("build", work);
  for (const file of git("ls-files", "-z").split("\0").filter(Boolean)) {
    const target = join(staging, file);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(vendor, file), target);
  }
  const relative = ".work/" + basename(staging);
  // Upstream checks this script out as CRLF even on macOS. Patches operate on the LF Git representation.
  const ps = join(staging, "illustrator-scripts/run-jsx.ps1");
  writeFileSync(ps, readFileSync(ps, "utf8").replace(/\r\n/g, "\n"));
  for (const patch of ["0001-posix-paths", "0002-bridge-once"]) {
    execFileSync("git", ["apply", "--no-index", "--directory=" + relative, "patches/" + patch + ".patch"], {
      cwd: root,
    });
  }
  const command = readFileSync(ps, "utf8");
  if (!command.includes("::GetActiveObject(") || command.split(".DoJavaScriptFile(").length !== 2)
    throw Error("Illustrator 단일 실행 패치 누락");
  writeFileSync(ps, command.replace(/\r?\n/g, "\r\n"));
  if (!readFileSync(join(staging, "src/utils/paths.ts"), "utf8").includes("Use native paths"))
    throw Error("경로 패치 누락");
  run(staging, "install", "--frozen-lockfile", "--ignore-scripts");
  run(staging, "exec", "tsc", "-p", "tsconfig.build.json", "--declaration");
  writeFileSync(join(staging, ".build-id"), sha);
  let backup;
  if (existsSync(dist)) {
    owned(dist);
    backup = join(mkdtempSync(join(work, "old-build-")), "mcp");
    renameSync(dist, backup);
  }
  try {
    renameSync(staging, dist);
  } catch (err) {
    if (backup && !existsSync(dist)) renameSync(backup, dist);
    throw err;
  }
  // Leave the last working cache intact until its replacement is installed.
  if (backup) {
    owned(backup);
    if (replaced(backup, dist)) rmSync(dirname(backup), { recursive: true });
    else console.warn("기존 캐시에 다른 파일이 있어 보관합니다.", backup);
  }
  console.log("Illustrator MCP 1.2.0 준비 완료 (경로와 단일 실행 패치 적용)");
}
