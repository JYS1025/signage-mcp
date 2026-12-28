import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { bundleKey, scratch } from "../scripts/workspace.mjs";
import { chatConfigs, learningTools } from "../scripts/chat-workspace.mjs";
import { installLearning, verifyConnection } from "../scripts/setup-learning.mjs";
import { assertDevelopmentCache } from "../scripts/prepare-vision.mjs";
import { connectedSource, sourceLayout } from "../dist/src/learning/source.js";

// Never probe the developer's project or a real installation. Use a non-executable fixture.
const mockModel = async () => {};
function fresh() {
  const base = join(scratch("source-learning"), "우리 간판", "signage-mcp");
  const script = join(base, "dist/src/illustrator/chat.js");
  mkdirSync(dirname(script), { recursive: true });
  writeFileSync(script, "throw Error('시험 연결 설정은 실행하지 않습니다.');");
  const layout = sourceLayout(base);
  return { ...layout, library: join(layout.app, "References") };
}

test("링크 설치는 Git 밖의 Chat에만 학습 도구 11개를 연결하고 반복해도 개인 자료를 바꾸지 않는다", async () => {
  const { base, app, library, id } = fresh();
  const before = bundleKey(base);
  assert.doesNotThrow(() => assertDevelopmentCache(base));
  const { chat, existing } = await installLearning(base, mockModel);
  assert.equal(chat, join(app, "Chat"));
  assert.equal(existing, false);
  assert.equal(connectedSource(base).id, id);
  assert.throws(() => assertDevelopmentCache(base), /모델을 그대로/);
  assert.equal(bundleKey(base), before);
  const read = (file) => readFileSync(join(chat, file), "utf8");
  const config = chatConfigs(process.execPath, base, false, true);
  for (const [file, text] of Object.entries(config)) {
    assert.equal(read(file), text);
    assert.match(text, /--source-learning/);
    assert.doesNotMatch(text, /--references|--panel|--subscription|--portable/);
  }
  assert.equal(learningTools.length, 11);
  assert(learningTools.includes("signage_update"));
  assert(read(".codex/config.toml").includes(JSON.stringify(learningTools)));
  for (const name of ["AGENTS.md", "CLAUDE.md", "GEMINI.md"]) {
    assert.match(read(name), /signage_local_skills/);
    assert.match(read(name), /signage_memory/);
  }
  assert.doesNotMatch(readFileSync(join(app, "START.txt"), "utf8"), /1-Connect.*실행하세요/);
  assert.deepEqual(
    readdirSync(library)
      .map((s) => s.normalize("NFC"))
      .sort(),
    ["매장", "병원", "치과", "학원"]
  );
  writeFileSync(join(library, "치과", "보존.png"), "fixture");
  const key = bundleKey(app);
  assert.deepEqual(await installLearning(base, mockModel), { chat, existing: true });
  assert.equal(bundleKey(app), key);
});

test("모델 준비 실패, 기존 ZIP 폴더, 다른 복제본과 경로 충돌 시 연결을 만들지 않는다", async () => {
  const { base, app } = fresh();
  await assert.rejects(
    installLearning(base, async () => {
      throw Error("모델 실패");
    }),
    /모델 실패/
  );
  assert(!existsSync(app));
  mkdirSync(app);
  writeFileSync(join(app, "기존 파일"), "KEEP");
  const key = bundleKey(app);
  let tries = 0;
  await assert.rejects(
    installLearning(base, async () => {
      tries++;
    }),
    /기존 설치/
  );
  assert.equal(tries, 0);
  assert.equal(bundleKey(app), key);
  const next = fresh();
  await installLearning(next.base, mockModel);
  const sibling = join(dirname(next.base), "다른 저장소");
  mkdirSync(sibling);
  assert.throws(() => connectedSource(sibling), /기존 설치/);
});

test("학습판 설치가 링크나 바뀐 설정을 따라가지 않고 실행 전 중단한다", async () => {
  const { base, app, library } = fresh();
  const other = scratch("protected-source");
  const link = process.platform === "win32" ? "junction" : "dir";
  symlinkSync(other, app, link);
  await assert.rejects(installLearning(base, mockModel), /기존 설치/);
  renameSync(app, join(dirname(app), "old-link"));
  const { chat } = await installLearning(base, mockModel);
  renameSync(library, join(app, "old-library"));
  symlinkSync(other, library, link);
  assert.throws(() => connectedSource(base), /기존 설치/);
  renameSync(library, join(app, "old-link"));
  renameSync(join(app, "old-library"), library);
  const config = join(chat, ".mcp.json");
  writeFileSync(config, "다른 연결");
  await assert.rejects(installLearning(base, mockModel), /기존 SignageMCP/);
  await assert.rejects(verifyConnection(base), /기존 SignageMCP/);
  assert.equal(readFileSync(config, "utf8"), "다른 연결");
  assert.deepEqual(readdirSync(other), []);
});
