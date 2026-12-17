import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readdirSync, readFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { fileHash, generated, scratch, workDir } from "./workspace.mjs";

const require = createRequire(import.meta.url);
const version = require("../package.json").devDependencies.electron;
const name = `electron-v${version}-win32-x64.zip`;
const digest = JSON.parse(readFileSync("node_modules/electron/checksums.json", "utf8"))[name];

export function windowsRuntime(download = false) {
  if (!/^\d+\.\d+\.\d+$/.test(version) || !/^[a-f0-9]{64}$/.test(digest)) throw Error("고정 배포본 누락");
  const releases = workDir("releases");
  for (const dir of readdirSync(releases, { withFileTypes: true })) {
    if (!dir.isDirectory() || !/^runtime-[A-Za-z0-9]{6}$/.test(dir.name)) continue;
    const target = join(releases, dir.name, name);
    if (!existsSync(target)) continue;
    if (!lstatSync(target).isFile() || fileHash(target) !== digest) throw Error("Windows 실행 엔진 파일 변조");
    return { target, version, digest };
  }
  if (!download) return { version, digest };
  const tmp = join(scratch("download", releases), name);
  execFileSync("curl", [
    "--fail",
    "--silent",
    "--show-error",
    "--location",
    "--retry",
    "2",
    "--proto",
    "=https",
    "--proto-redir",
    "=https",
    "--output",
    tmp,
    `https://github.com/electron/electron/releases/download/v${version}/${name}`,
  ]);
  if (fileHash(tmp) !== digest) throw Error("Windows 배포 파일의 체크섬을 확인해 주세요.");
  const result = generated("releases", "runtime");
  const target = join(result.dir, name);
  renameSync(tmp, target);
  result.finish();
  return { target, version, digest };
}
