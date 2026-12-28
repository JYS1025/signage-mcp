// Packaging and the offline verifier consume the same release manifest.
import { pkg } from "./release.mjs";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { root } from "./workspace.mjs";

export const chatDocuments = {
  "GUIDE.pdf": "docs/guides/setup.pdf",
  "GUIDE-mobile.pdf": "docs/guides/setup-mobile.pdf",
  "FIRST.txt": "docs/guides/FIRST.txt",
  "PHRASES.txt": "docs/guides/setup-prompts.txt",
};

export const instructions = ["AGENTS.md", "CLAUDE.md", "GEMINI.md"];
export const nodeVersion = "24.24.0";

// https://nodejs.org/dist/v24.24.0/SHASUMS256.txt
export function chatRelease(windows, learning = false) {
  const version = learning ? pkg.learningVersion : pkg.chatVersion;
  const target = windows ? "windows-x64" : "mac-arm64";
  const runtime = windows ? "win-x64" : "darwin-arm64";
  const release = "node-v" + nodeVersion + "-" + runtime;
  return {
    target,
    release,
    version,
    name: "SignageMCP-" + version + "-" + target + ".zip",
    archive: release + (windows ? ".zip" : ".tar.gz"),
    digest: windows
      ? "97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc"
      : "a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14",
  };
}

export function kitDocs(learning) {
  const read = (file) => readFileSync(join(root, "docs", file), "utf8");
  const start = read("CHAT_START.txt"),
    rules = read("CHAT_RULES.md");
  if (!learning) return { start, rules };
  // Keep legacy PNG instructions in the old kit only. Share the artwork walkthrough
  // between the GitHub and ZIP learning installs.
  const learn = read("LEARN.txt");
  const intro = learn.slice(learn.indexOf("1   기존 간판"), learn.indexOf("2   내 스킬"));
  const setup = start.slice(0, start.indexOf("기존 간판을 고르고"));
  const practice = start.slice(start.indexOf("이 버전은 측정한"));
  const editRules = rules.slice(0, rules.indexOf("## 내 간판으로"));
  if (
    !intro.includes("검토번호 [") ||
    !setup.includes("FIRST.txt") ||
    !practice.includes("고객 문구") ||
    !editRules.includes("signage_apply")
  )
    throw Error("학습판 안내서의 단락 구성을 확인하세요.");
  return {
    start:
      setup
        .replaceAll(pkg.chatVersion, pkg.learningVersion)
        .replace(
          "이전 버전이 있다면 새 위치에 풀어 주세요. 고객 폴더와 분리하세요.",
          "기존 설치는 쓰던 Chat에서 업데이트하세요. 원래 폴더에 압축을 풀지 마세요."
        ) +
      "다음 업데이트는 같은 Chat에서 ‘간판 프로그램 업데이트해 줘.’라고 하세요.\n설치 후 코덱스를 완전히 종료하고 같은 Chat을 다시 여세요. 스킬과 수정 기록은 그대로예요.\n\n" +
      intro +
      practice
        .replace(
          "이 버전은 측정한 규칙을 저장하는 단계까지예요. 저장한 기준은 파일에서 직접 확인하세요.",
          "첫 시안을 만든 뒤 내-디자인-스킬.txt의 마지막 비교 문장 한 줄만 복사해 보내세요.\n인쇄용 5~6쪽, 휴대폰용 9~12쪽이나 LEARN.txt를 보세요."
        )
        .replace("PNG, 고객 문구", "AI·PDF·PNG, 고객 문구"),
    rules: editRules + read("LEARNING_RULES.md"),
    learn,
  };
}
