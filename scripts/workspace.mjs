// Build outputs live under .work. Never infer ownership from a directory name alone.
import { createHash } from "node:crypto";
import {
  closeSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  readSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

export const root = realpathSync(fileURLToPath(new URL("../", import.meta.url)));

export const upstream = {
  path: "vendor/Illustrator-MCP",
  url: "https://github.com/axcel-blade/Illustrator-MCP.git",
  sha: "651cd055cfd15ae5fd51ff7e9a610b1f375f87e8",
};

const marker = ".signage-generated";
export const groups = ["qa", "releases"];
const label = /^[a-z][a-z0-9-]*$/;

export function workDir(group) {
  if (group !== undefined && !label.test(group)) throw Error("작업 폴더 이름을 확인하세요.");
  let dir = root;
  for (const part of group ? [".work", group] : [".work"]) {
    dir = join(dir, part);
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    if (!lstatSync(dir).isDirectory()) throw Error("작업 경로가 폴더가 아니거나 링크입니다.");
  }
  return dir;
}

function track(dir) {
  const initial = lstatSync(dir, { bigint: true });
  return () => {
    const now = lstatSync(dir, { throwIfNoEntry: false, bigint: true });
    return now?.isDirectory() && now.dev === initial.dev && now.ino === initial.ino && realpathSync(dir) === dir;
  };
}

// Schedule disposal as soon as a private scratch folder is created, including on thrown build errors.
// If a successful build renamed this folder into place, the old pathname no longer belongs to us.
export function scratch(name, parent = tmpdir()) {
  if (!label.test(name)) throw Error("임시 폴더 이름을 확인하세요.");
  const path = mkdtempSync(join(realpathSync(parent), name + "-"));
  const sameDirectory = track(path);
  process.once("exit", () => {
    if (sameDirectory()) rmSync(path, { recursive: true, force: true, maxRetries: 3 });
  });
  return path;
}

// All file reads here are synchronous. Reuse one small buffer even for a complete Electron bundle.
const chunk = Buffer.allocUnsafe(256 * 1024);
export function fileHash(file) {
  const hash = createHash("sha256");
  const fd = openSync(file, "r");
  try {
    let n;
    while ((n = readSync(fd, chunk))) hash.update(chunk.subarray(0, n));
  } finally {
    closeSync(fd);
  }
  return hash.digest("hex");
}

// Hash relative paths, modes, link destinations and payloads, ignoring only build timestamps.
// Framework symlinks belong to the Mac app. They are never followed or accepted as cleanup targets.
export function bundleKey(path) {
  const digest = createHash("sha256");
  function visit(folder) {
    for (const name of readdirSync(folder).sort()) {
      const file = join(folder, name),
        info = lstatSync(file);
      const data = info.isFile() ? fileHash(file) : info.isSymbolicLink() ? readlinkSync(file) : null;
      digest.update(JSON.stringify([file.slice(path.length), info.mode, data]));
      if (info.isDirectory()) visit(file);
    }
  }
  visit(path);
  return digest.digest("hex");
}

function fingerprint(path) {
  const digest = createHash("sha256").update(JSON.stringify([basename(dirname(path)), basename(path)]));
  function visit(dir) {
    for (const name of readdirSync(dir).sort()) {
      if (dir === path && name === marker) continue;
      const item = join(dir, name);
      const stat = lstatSync(item);
      if (/^(?:accounts\.v1|\.env(?:\..*)?)$|\.(?:ai|ait|psd|eps|sqlite.*)$/i.test(name))
        throw Error("원본과 계정 자료는 정리 대상으로 등록할 수 없습니다.");
      if (stat.isDirectory()) {
        digest.update(JSON.stringify(["dir", item.slice(path.length)]));
        visit(item);
      } else if (stat.isFile() && stat.nlink === 1) {
        digest.update(JSON.stringify(["file", item.slice(path.length), fileHash(item)]));
      } else throw Error("링크나 특수 파일이 포함되어 있습니다.");
    }
  }
  visit(path);
  return digest.digest("hex");
}

export function generated(group, name) {
  if (!groups.includes(group) || !label.test(name)) throw Error("잘못된 산출물 위치입니다.");
  const dir = mkdtempSync(join(workDir(group), name + "-"));
  const sameDirectory = track(dir);
  return {
    dir,
    finish() {
      if (!sameDirectory()) throw Error("산출물 위치가 바뀌었습니다.");
      writeFileSync(join(dir, marker), fingerprint(dir), { flag: "wx", mode: 0o600 });
    },
  };
}

export function unchanged(path) {
  const group = basename(dirname(path));
  if (!groups.includes(group) || !/^[a-z][a-z0-9-]*-[A-Za-z0-9]{6}$/.test(basename(path))) return false;
  try {
    if (dirname(resolve(path)) !== join(root, ".work", group)) return false;
    for (const dir of [dirname(dirname(path)), dirname(path), path])
      if (!lstatSync(dir).isDirectory()) return false;
    const file = join(path, marker);
    const info = lstatSync(file);
    return (
      info.isFile() && info.nlink === 1 && info.size === 64 && readFileSync(file, "utf8") === fingerprint(path)
    );
  } catch {
    return false;
  }
}
