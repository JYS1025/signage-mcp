// Inspect the proposed source tree without staging files, traversing the submodule or contacting a service.
import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync } from "node:fs";
import { join, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { root, upstream } from "./workspace.mjs";

const { path: vendor, sha: gitlink } = upstream;
const local =
  /(?:^|\/)(?:\.work|node_modules|dist|deliverables|output|references|private|\.codex|\.agents|\.claude|\.env(?:\..*)?|\.npmrc|\.mcp\.json|accounts\.v1[^/]*|illustrator-proof-[^/]*)(?:\/|$)|\.(?:ai|ait|eps|psd|sqlite[^/]*|db(?:-.+)?|zip(?:\.sha256)?|key|pem|pfx|p12|dmg|exe|msi|log)$/i;
const machine =
  /(?:\/(?:Users|home)\/[^/\s]+\/|\/(?:private\/)?var\/folders\/|\b[a-z]:[\\/]Users[\\/][^\\/\s]+[\\/])/i;
const credential =
  /-----BEGIN (?:[\w ]+ )?PRIVATE KEY-----|\b(?:sk-[\w-]{24,}|gh[pousr]_\w{30,}|github_pat_\w{30,}|AIza[\w-]{35}|AKIA[A-Z0-9]{16})/;
const binary = /\.(?:otf|png|webp|pdf)$/i;
const required = [
  "README.md",
  ".gitattributes",
  ".gitignore",
  ".gitmodules",
  "package.json",
  "pnpm-lock.yaml",
  "src/illustrator/chat.ts",
  "scripts/prepare.mjs",
  "assets/fonts/OFL.txt",
  "assets/fonts/Pretendard-ExtraBold.otf",
];

function inspectName(name) {
  if (/\.(?:onnx|onnx_data|wasm|safetensors)$/i.test(name)) throw Error("모델과 런타임은 빌드 전용 파일입니다.");
  if (/[\x00-\x1f\x7f]/.test(name)) throw Error("파일 이름에 제어 문자가 있습니다.");
  if (local.test(name)) throw Error("개인 자료 또는 로컬 산출물이 포함되었습니다. Git 파일 목록을 확인하세요.");
  if (
    binary.test(name) &&
    !/^(?:assets\/fonts\/|docs\/(?:assets|guides|evidence)\/|examples\/dental\/)/.test(name)
  )
    throw Error("검토 범위 밖의 바이너리 파일이 있습니다.");
}

// Check inline Markdown links, single-image <picture> sources and simple heading slugs.
export function checkLinks(files, docs) {
  const targets = new Set(files);
  for (const file of files) {
    for (let folder = posix.dirname(file); folder !== "."; folder = posix.dirname(folder)) targets.add(folder);
  }
  let links = 0;
  for (const [doc, source] of docs) {
    const linksInText = source.matchAll(/\]\((?!https?:\/\/)([^)\n]+)\)/g);
    const images = source.matchAll(/<(?:img|source)\b[^>]*?\s(?:src|srcset)=["'](?!https?:\/\/)([^"'\s,]+)["']/gi);
    for (const [, href] of [...linksInText, ...images]) {
      const [relative, fragment] = href.split("#").map(decodeURIComponent);
      const file = relative ? posix.join(posix.dirname(doc), relative) : doc;
      if (relative.startsWith("/") || !targets.has(file.replace(/\/$/, "")))
        throw Error(doc + " → 저장소에 없는 경로 " + href);
      if (fragment && docs.has(file)) {
        const headings = [...docs.get(file).matchAll(/^#{1,6} (.+)$/gm)].map(([, text]) =>
          text
            .trim()
            .toLowerCase()
            .replace(/[^\p{L}\p{N} _-]/gu, "")
            .replaceAll(" ", "-")
        );
        if (!headings.includes(fragment)) throw Error(doc + " → 문서에 없는 제목 " + href);
      }
      links++;
    }
  }
  return { documents: docs.size, localLinks: links };
}

function inspectContents(name, data) {
  if (binary.test(name)) return;
  if (data.includes(0)) throw Error("분류되지 않은 바이너리가 있습니다. 파일 목록을 확인하세요.");
  const text = data.toString("utf8");
  if (machine.test(text) || credential.test(text))
    throw Error(name + "에 개인 경로 또는 인증 정보 형식이 있습니다.");
  return text;
}

export function verifyRepository({ staged = false, cwd = root } = {}) {
  const git = (...args) => execFileSync("git", args, { cwd, maxBuffer: 8 * 1024 ** 2 });
  const list = (...args) =>
    git("ls-files", "-z", ...args)
      .toString()
      .split("\0")
      .filter(Boolean);
  const tracked = new Map(
    list("--stage").map((line) => {
      const [info, path, extra] = line.split("\t");
      if (
        !/^(?:100644|100755|160000) [\da-f]+ 0$/.test(info) ||
        !path ||
        extra !== undefined ||
        (info.startsWith("160000 ") && path !== vendor)
      )
        throw Error("링크, 충돌 또는 특수 파일 이름을 확인하세요.");
      return [path, info];
    })
  );
  if (tracked.get(vendor) !== "160000 " + gitlink + " 0") throw Error("Illustrator-MCP 고정 커밋이 다릅니다.");
  const names = [...tracked.keys(), ...(staged ? [] : list("--others", "--exclude-standard"))];
  const ignored = list("--cached", "--ignored", "--exclude-standard");
  if (ignored.length)
    throw Error("제외 대상이 Git에 등록되어 있습니다. git ls-files -ci --exclude-standard 로 확인하세요.");
  const docs = new Map();
  const seen = new Set();
  let bytes = 0;
  for (const name of names) {
    if (name === vendor) continue;
    inspectName(name);
    const key = name.normalize("NFC").toLowerCase();
    if (seen.has(key)) throw Error("경로의 대소문자 또는 유니코드 구성이 충돌합니다.");
    seen.add(key);
    const path = join(cwd, name);
    if (!staged && !lstatSync(path, { throwIfNoEntry: false })?.isFile())
      throw Error("일반 파일이 아니거나 삭제된 항목입니다. " + name);
    const contents = staged ? git("cat-file", "blob", ":" + name) : readFileSync(path);
    bytes += contents.length;
    const text = inspectContents(name, contents);
    if (name.endsWith(".md")) docs.set(name, text);
    if (name === ".gitmodules") {
      const expected = ['[submodule "' + vendor + '"]', "path = " + vendor, "url = " + upstream.url];
      const lines = text
        .trim()
        .split("\n")
        .map((s) => s.trim());
      if (lines.join("\n") !== expected.join("\n")) throw Error("서브모듈의 경로 또는 주소를 확인하세요.");
    }
  }
  for (const name of required) if (!names.includes(name)) throw Error("필수 파일이 없습니다. " + name);
  return {
    source: staged ? "index" : "worktree",
    files: names.length - 1,
    submodules: 1,
    bytes,
    ...checkLinks(names, docs),
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const staged = process.argv[2] === "--staged";
  if (process.argv.length !== (staged ? 3 : 2)) throw Error("verify:repo [--staged]");
  try {
    console.log(JSON.stringify(verifyRepository({ staged }), null, 2));
  } catch (error) {
    console.error("저장소 검사 실패 ·", error.message);
    process.exitCode = 1;
  }
}
