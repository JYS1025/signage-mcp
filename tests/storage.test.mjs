import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";

// The CLI and all simulated user data live in an isolated project, even on failure.
async function project(t) {
  const root = mkdtempSync(join(realpathSync(tmpdir()), "간판 관리-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const scripts = join(root, "scripts");
  mkdirSync(scripts);
  for (const file of ["workspace.mjs", "storage.mjs"]) copyFileSync(join("scripts", file), join(scripts, file));
  const api = await import(pathToFileURL(join(scripts, "workspace.mjs")).href);
  const run = (...args) => execFileSync(process.execPath, args, { cwd: root, encoding: "utf8", stdio: "pipe" });
  const scan = (...args) => JSON.parse(run("scripts/storage.mjs", "--json", ...args));
  function example(group = "qa") {
    const out = api.generated(group, "sample");
    mkdirSync(join(out.dir, "screens"));
    writeFileSync(join(out.dir, "screens", "example.png"), "0123456789");
    out.finish();
    return out.dir;
  }
  return { root, api, run, scan, example };
}

test("용량 조회는 읽기 전용이고 명시한 정리는 완성된 시험·빌드만 한 번 지운다", async (t) => {
  const { root, scan, example } = await project(t);
  const products = [example(), example("releases")];
  for (const dir of ["deliverables", "output", "private", ".work/archive", ".work/mcp", ".work/qa/other-123456"]) {
    mkdirSync(join(root, dir), { recursive: true });
    writeFileSync(join(root, dir, "원본.ai"), "keep");
  }
  const before = scan();
  assert.equal(before.apply, false);
  assert.equal(before.candidates.length, 2);
  assert(products.every((p) => existsSync(p)));
  const cleaned = scan("--apply");
  assert.equal(cleaned.apply, true);
  assert.deepEqual(cleaned.candidates, before.candidates);
  assert(products.every((p) => !existsSync(p)));
  assert.equal(scan("--apply").cleanable, 0);
  assert.equal(readdirSync(root, { recursive: true }).filter((p) => p.endsWith(".ai")).length, 6);
});
test("수정한 바이트·빈 폴더·추가한 원본·누락 파일·미완성 결과는 보존한다", async (t) => {
  const { api, example, scan } = await project(t);
  const dirs = [example(), example(), example(), example(), api.generated("releases", "partial").dir];
  writeFileSync(join(dirs[0], "screens/example.png"), "012345678X");
  mkdirSync(join(dirs[1], "빈 폴더"));
  writeFileSync(join(dirs[2], "시안.ai"), "keep");
  rmSync(join(dirs[3], "screens/example.png"));
  assert.deepEqual(scan("--apply").candidates, []);
  assert(dirs.every((p) => existsSync(p)));
});
test("심볼릭 링크와 외부 하드 링크는 따라가지 않고 상위 작업 경로가 바뀌면 생성을 거부한다", async (t) => {
  const { root, api, example, scan } = await project(t);
  const a = example(),
    b = example();
  const target = join(root, "original.png");
  linkSync(join(a, "screens/example.png"), target);
  symlinkSync(target, join(b, "linked.png"));
  symlinkSync(root, join(root, ".work/qa/loop-abcdef"), "dir");
  assert.deepEqual(scan("--apply").candidates, []);
  const work = join(root, ".work");
  renameSync(work, join(root, "real"));
  symlinkSync(join(root, "real"), work, "dir");
  assert.throws(() => api.generated("qa", "unsafe"));
  assert.equal(scan("--apply").candidates.length, 0);
  assert.equal(readFileSync(target, "utf8"), "0123456789");
});
test("지정 경로 밖으로 나가는 인수와 계정·작업 파일 등록을 거절한다", async (t) => {
  const { api, scan } = await project(t);
  assert.throws(() => api.generated("archive", "build"));
  assert.throws(() => api.generated("qa", "../escape"));
  assert.throws(() => scan("--apply", "../private"));
  for (const file of ["work.AI", "library.sqlite-wal", "accounts.v1", ".env.local"]) {
    const result = api.generated("qa", "safety");
    writeFileSync(join(result.dir, file), "keep");
    assert.throws(() => result.finish());
  }
  assert.deepEqual(scan("--apply").candidates, []);
});
test("임시 폴더는 실패해도 사라지고 이름이 바뀐 결과나 같은 경로의 새 폴더는 유지한다", async (t) => {
  const { root, run } = await project(t);
  const launch = (task) =>
    run(
      "--input-type=module",
      "-e",
      `
    import {scratch} from "./scripts/workspace.mjs";
    import {mkdirSync,renameSync} from "node:fs";
    const p=scratch("stage",process.cwd());
    ${task}`
    );
  assert.throws(() => launch('throw Error("expected")'));
  assert.deepEqual(readdirSync(root), ["scripts"]);
  launch('renameSync(p,"result"); mkdirSync(p);');
  assert(readdirSync(root).some((p) => p.startsWith("stage-")));
  assert(existsSync(join(root, "result")));
});

test("앱 비교는 생성 시각을 무시하고 내용·이름·권한·심볼릭 링크 목적지를 구별한다", async (t) => {
  const { api, root } = await project(t);
  const bundle = join(root, "실행본");
  mkdirSync(bundle);
  const main = join(bundle, "studio");
  const key = () => api.bundleKey(bundle);
  writeFileSync(main, "test", { mode: 0o600 });
  const original = key();
  utimesSync(main, 1234567890, 1234567890);
  assert.equal(key(), original);
  writeFileSync(main, "TEST");
  assert.notEqual(key(), original);
  writeFileSync(main, "test");
  if (process.platform !== "win32") {
    chmodSync(main, 0o700);
    assert.notEqual(key(), original);
    chmodSync(main, 0o600);
  }
  assert.equal(key(), original);
  renameSync(main, main + "-new");
  assert.notEqual(key(), original);
  const alias = join(bundle, "current");
  symlinkSync("studio-new", alias);
  const previous = key();
  rmSync(alias);
  symlinkSync("studio-old", alias);
  assert.notEqual(key(), previous);
});
