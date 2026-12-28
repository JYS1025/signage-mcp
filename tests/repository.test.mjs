import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { checkLinks, verifyRepository } from "../scripts/check-repo.mjs";
import { chatDocuments, kitDocs } from "../scripts/chat-release.mjs";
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

test("학습판 첫 질문은 파일을 열지 않고 내 작업에서 스킬을 만드는 순서로 안내한다", () => {
  const prompt = readFileSync(join(root, chatDocuments["FIRST.txt"]), "utf8").trim();
  assert.match(
    prompt,
    /^내 간판으로 디자인 스킬을 먼저 만들고 싶어\. 파일은 열지 말고 준비할 일부터 하나씩 알려 줘\.$/
  );
  const { start, learn, rules } = kitDocs(true);
  const phrases = readFileSync(join(root, chatDocuments["PHRASES.txt"]), "utf8");
  for (const text of [start, phrases, learn]) {
    const steps = ["검토표만 만들어", "검토번호 [", "저장번호 [", "내-디자인-스킬.txt"];
    if (text !== start) steps.push("시안 그림만 보여", "저장한 규칙과 비교");
    let prev = -1;
    for (const label of steps) {
      const at = text.indexOf(label);
      assert(at > prev, label);
      prev = at;
    }
  }
  assert(start.includes(prompt) && phrases.includes(prompt));
  for (const path of ["README.md", "docs/CHAT.md"]) {
    const doc = readFileSync(join(root, path), "utf8");
    const first = doc.indexOf(prompt);
    const save = doc.indexOf("내-디자인-스킬.txt");
    const draft = doc.indexOf("상호 크기 설정 80%");
    const compare = doc.indexOf("저장한 규칙과 비교해 줘.");
    const install = doc.indexOf("https://github.com/JYS1025/signage-mcp");
    assert(install >= 0 && install < first && first < save && save < draft && draft < compare, path);
    assert(doc.includes("chat:setup:learning"), path);
  }
  assert.match(start, /마지막 비교 문장 한 줄/);
  assert.doesNotMatch(kitDocs(false).start, /마지막 비교 문장/);
  assert.match(rules, /검토표 확인 → 후보 선택·저장 → 첫 시안과 비교/);
  assert.match(rules, /파일 열기, 검토표 생성, 시안 제작을 시작하지 않는다/);
  for (const token of ["format=ai", "format=pdf", "format=illustrator", "상호 글꼴 font", "상호 자간 tracking"])
    assert(rules.includes(token), token);
  for (const text of [start, learn, phrases]) {
    assert.match(text, /\.ai 사본으로 벽면 간판 검토표만/);
    assert.match(text, /PDF 호환/);
    assert.match(text, /Illustrator 객체/);
    assert.doesNotMatch(text, /PNG만 (바로 )?넣/);
  }
  assert.doesNotMatch(kitDocs(false).rules, /format=illustrator/);
});

test("인쇄·휴대폰 안내서의 스킬 우선 순서와 세 PDF의 설치법·복사용 문장이 일치한다", async () => {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const url = "https://github.com/JYS1025/signage-mcp";
  const normalize = (s) => s.replace(/\s+/g, " ").trim();
  const guide = (name) => join(root, "docs/guides", name);
  const prompts = readFileSync(guide("setup-prompts.txt"), "utf8").replaceAll("\r\n", "\n");
  const install = normalize(prompts.split("\n\n").find((block) => block.startsWith(url + "\n")) ?? "");
  assert.match(install, /서브모듈.*chat:setup:learning.*도구 11개/);
  // 파일 전체를 복사해도 안내 문구가 채팅에 들어가지 않아야 한다.
  assert.equal(normalize(readFileSync(guide("설치문장.txt"), "utf8")), install);
  for (const path of [join(root, "README.md"), guide("editing-prompts.txt")])
    assert(normalize(readFileSync(path, "utf8")).includes(install), path);

  const first = normalize(readFileSync(guide("FIRST.txt"), "utf8"));
  for (const { file, length, githubPage, zipPage, firstPage, choicesAt, targets } of [
    {
      file: "setup.pdf",
      length: 10,
      githubPage: 2,
      zipPage: 9,
      firstPage: 2,
      choicesAt: 1,
      targets: [2, 3, 5, 9],
    },
    {
      file: "setup-mobile.pdf",
      length: 20,
      githubPage: 3,
      zipPage: 17,
      firstPage: 4,
      choicesAt: 2,
      targets: [3, 5, 9, 17],
    },
    { file: "editing.pdf", length: 3, githubPage: 3, zipPage: 3, firstPage: 3 },
  ]) {
    const task = getDocument({ data: new Uint8Array(readFileSync(guide(file))), useSystemFonts: false });
    try {
      const pdf = await task.promise;
      assert.equal(pdf.numPages, length);
      const github = await pdf.getPage(githubPage);
      const text = async (page) => {
        const { items } = await page.getTextContent();
        return normalize(items.map((item) => item.str + (item.hasEOL ? "\n" : "")).join(""));
      };
      const githubText = await text(github);
      assert(githubText.includes(install), file);
      assert(
        (await github.getAnnotations()).some((link) => link.url === url),
        file
      );
      const zip = await text(await pdf.getPage(zipPage));
      for (const label of ["Download ZIP", "1-Connect.command", "1-Connect.cmd"])
        assert(zip.includes(label), file + " · " + label);
      const intro = await text(await pdf.getPage(firstPage));
      for (const label of [first, "Chat", "signage-illustrator", "윈도우", "맥"])
        assert(intro.includes(label), file + " · " + label);
      if (choicesAt) {
        const choices = await pdf.getPage(choicesAt);
        const links = (await choices.getAnnotations()).filter((link) => link.dest);
        const jumps = await Promise.all(links.map(async (link) => (await pdf.getPageIndex(link.dest[0])) + 1));
        assert.deepEqual(jumps.slice(0, 4), targets);
        const copying = await text(choices);
        for (const label of ["복사", "붙여넣기", "위쪽 화살표"])
          assert(copying.includes(label), file + " · " + label);
        for (const label of ["설치문장.txt", "Ctrl + A", "command + A"])
          assert(githubText.includes(label), file + " · " + label);
        assert(intro.includes("FIRST.txt") && intro.includes("새 채팅"), file);
        const pages = [];
        for (let page = 1; page <= length; page++) pages.push(await text(await pdf.getPage(page)));
        const all = pages.join(" ");
        let prev = -1;
        for (const label of [
          url,
          first,
          "검토표만 만들어",
          "검토번호 [",
          "저장번호 [",
          "내-디자인-스킬.txt",
          "상호 크기 설정 80%",
          "맨 아래 한 줄만 복사",
          "저장한 규칙과 비교",
          "54.6%",
          "65.5%",
          "수정 기록표를 만들어",
          "치과 벽면 간판 연습 예제 두 장",
          "간판 프로그램을 새 버전으로 바꿔 줘.",
        ]) {
          const at = all.indexOf(label);
          assert(at > prev, file + " · " + label);
          prev = at;
        }
      }
    } finally {
      await task.destroy();
    }
  }
});

test("고정 커밋과 다른 gitlink와 임의 서브모듈 추가를 거부한다", () => {
  const { git, write, verify } = repository();
  write(".gitmodules", '[submodule "extra"]\npath = extra\nurl = https://example.invalid/\n');
  assert.throws(() => verify(), /서브모듈/);
  git("update-index", "--cacheinfo", "160000," + "1".repeat(40) + "," + upstream.path);
  assert.throws(() => verify(true), /고정 커밋/);
});
