import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { checkLinks, verifyRepository } from "../scripts/check-repo.mjs";
import { root, scratch, upstream } from "../scripts/workspace.mjs";

// Do not touch the developer's real index or use live configuration and artwork.
function repository() {
  const cwd = scratch("signage-repo");
  const git = (...args) => execFileSync("git", ["-c", "core.hooksPath=/dev/null", ...args], { cwd });
  const write = (name, text) => {
    const path = join(cwd, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  };
  git("init", "-q");
  for (const name of [".gitignore", ".gitmodules", ".gitattributes"])
    copyFileSync(join(root, name), join(cwd, name));
  for (const name of [
    "package.json",
    "pnpm-lock.yaml",
    "scripts/prepare.mjs",
    "src/illustrator/chat.ts",
    "assets/fonts/OFL.txt",
    "assets/fonts/Pretendard-ExtraBold.otf",
  ])
    write(name, "fixture\n");
  write("README.md", "[시작](docs/guide.md#첫-사용)\n");
  write("docs/guide.md", "## 첫 사용\n[코드](../src/illustrator)\n");
  git("add", "--all");
  git("update-index", "--add", "--cacheinfo", "160000," + upstream.sha + "," + upstream.path);
  const verify = (staged = false) => verifyRepository({ staged, cwd });
  return { git, write, verify };
}

test("설치 파일과 원본, 연결 정보는 제외하고 강제로 추가된 경우 거부한다", () => {
  const { git, write, verify } = repository();
  const baseline = verify();
  assert.equal(baseline.localLinks, 2);
  for (const path of [
    "References/치과/작업.png",
    "draft.AI",
    "sign.PDF",
    "input.svg",
    "nested/file.ait",
    "output/notes.txt",
    "deliverables/guide.txt",
    ".work/mcp/test.json",
    ".env.local",
    ".mcp.json",
    ".codex/config.toml",
    ".agents/mcp_config.json",
    "library.sqlite-wal",
    "local.zip",
    "local.zip.sha256",
  ])
    write(path, "synthetic");
  assert.deepEqual(verify(), baseline);
  git("add", "--force", ".mcp.json");
  assert.throws(() => verify(true), /제외 대상/);
});

test("작업본이 수정된 후에도 커밋 후보의 개인 경로와 자격 증명 형식을 차단한다", () => {
  const { git, write, verify } = repository();
  const fake = "sk-" + "x".repeat(32);
  write("note.md", fake);
  git("add", "note.md");
  write("note.md", "공개 예제");
  assert.doesNotThrow(() => verify());
  assert.throws(
    () => verify(true),
    (e) => e.message.includes("인증 정보") && !e.message.includes(fake)
  );
  git("add", "note.md");
  assert.doesNotThrow(() => verify(true));
  for (const path of [["", "Users", "demo", "design"].join("/"), ["C:", "Users", "demo", "design"].join("\\")]) {
    write("note.md", path);
    assert.throws(() => verify(), /개인 경로/);
  }
});

test("Git에 들어가지 않은 그림과 오탈자가 있는 제목을 구별한다", () => {
  const { write, verify } = repository();
  write("docs/guide.md", "## 첫 사용\n![사진](assets/skill-check.svg)");
  write("docs/assets/skill-check.svg", "<svg/>");
  const result = verify();
  assert.equal(result.files, verify(true).files + 1);
  write("docs/guide.md", "## 첫 사용\n![그림](../output/preview.png)");
  write("output/preview.png", "synthetic");
  assert.throws(() => verify(), /없는 경로/);
  write("docs/guide.md", "## 첫 사용법");
  assert.throws(() => verify(), /없는 제목/);
  assert.equal(verify(true).localLinks, 2);
  const docs = new Map([["guide.md", "## 내 시안\n[문서](#내-시안)\n[외부](https://example.invalid)"]]);
  assert.deepEqual(checkLinks([...docs.keys()], docs), { documents: 1, localLinks: 1 });
});

test("README 표지의 기본 이미지와 어두운 테마용 이미지가 모두 저장소에 있어야 한다", () => {
  const docs = new Map([
    [
      "README.md",
      '<picture>\n  <source media="(prefers-color-scheme: dark)" srcset="docs/night.webp">\n  <img src="docs/day.webp" alt="간판">\n</picture>',
    ],
  ]);
  const files = ["README.md", "docs/day.webp", "docs/night.webp"];
  assert.equal(checkLinks(files, docs).localLinks, 2);
  for (const image of files.slice(1))
    assert.throws(
      () =>
        checkLinks(
          files.filter((file) => file !== image),
          docs
        ),
      /없는 경로/
    );
});

test("고정 커밋과 다른 gitlink와 임의 서브모듈 추가를 거부한다", () => {
  const { git, write, verify } = repository();
  write(".gitmodules", '[submodule "extra"]\npath = extra\nurl = https://example.invalid/\n');
  assert.throws(() => verify(), /서브모듈/);
  git("update-index", "--cacheinfo", "160000," + "1".repeat(40) + "," + upstream.path);
  assert.throws(() => verify(true), /고정 커밋/);
});
