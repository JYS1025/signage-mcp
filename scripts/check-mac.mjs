// Run only a recorded release or a verified local build. Dispose of the extracted copy on exit.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import assert from "node:assert/strict";
import { fileHash, root, scratch, unchanged } from "./workspace.mjs";

assert(process.platform === "darwin" && process.arch === "arm64");
const version = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version;
const name = "SignageStudio-" + version + "-mac-arm64.zip";
const stable = join(root, "deliverables", name);
const zip = resolve(process.argv[2] ?? stable);
assert.equal(basename(zip), name);
if (zip === stable) {
  const record = JSON.parse(readFileSync(join(root, "docs/evidence/desktop/release.json"), "utf8"));
  assert.equal(fileHash(zip), record.sha256);
} else {
  assert.equal(dirname(dirname(zip)), join(root, ".work/releases"));
  assert(unchanged(dirname(zip)), "로컬 패키지 확인 실패");
}
assert.equal(readFileSync(zip + ".sha256", "utf8").trim(), fileHash(zip) + "  " + name);
const stage = scratch("signage-mac");
const app = join(stage, "간판공방.app");
const binary = join(app, "Contents/MacOS/SignageStudio");
const run = (cmd, ...args) => execFileSync(cmd, args, { cwd: root, stdio: "inherit" });
const verify = () => run("codesign", "--verify", "--strict", "--deep", app);
run("ditto", "-x", "-k", zip, stage);
verify();
run(process.execPath, "scripts/check-external-mcp.mjs", app);
for (const group of ["desktop", "hig", "subscriptions"])
  run(process.execPath, "scripts/check-" + group + ".mjs", binary);
verify();
console.log("Mac ZIP · 서명, MCP, 화면과 구독 연동 검사 완료");
