import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
const packed = resolve(process.argv[2] || "deliverables/간판공방.app");
const mac = packed.endsWith(".app");
const command = join(packed, mac ? "Contents/MacOS/SignageStudio" : "SignageStudio.exe");
const script = join(packed, mac ? "Contents/Resources" : "resources", "app/dist/src/illustrator/server.js");
const resources = join(packed, mac ? "Contents/Resources" : "resources", "app");
assert(!existsSync(join(resources, "dist/dev")));
assert(!existsSync(join(resources, "dev")));
for (const name of ["providers.js", "agent.js", "main.js"])
  assert.doesNotMatch(
    readFileSync(join(resources, "dist/src/desktop", name), "utf8"),
    /api\.anthropic\.com|generativelanguage\.googleapis\.com|key-providers|case ["']connect["']/
  );
assert.doesNotMatch(readFileSync(join(resources, "desktop/preload.cjs"), "utf8"), /["']connect["']/);
const version = JSON.parse(readFileSync("package.json", "utf8")).version;
const home = mkdtempSync(join(tmpdir(), "간판 MCP 시험 "));
const client = new Client({ name: "local-proof", version: "1.0.0" });
try {
  const transport = new StdioClientTransport({
    command,
    args: [script],
    cwd: home,
    stderr: "ignore",
    env: {
      ELECTRON_RUN_AS_NODE: "1",
      HOME: home,
      USERPROFILE: home,
      ...(mac ? { PATH: "/usr/bin:/bin:/usr/sbin:/sbin" } : {}),
      LOG_LEVEL: "error",
    },
  });
  await client.connect(transport);
  const id = client.getServerVersion();
  assert.deepEqual(id, { name: "signage-illustrator", version });
  const tools = (await client.listTools()).tools.map((t) => t.name).sort();
  assert.deepEqual(tools, [
    "signage_apply",
    "signage_clear",
    "signage_plan_edit",
    "signage_plan_new",
    "signage_selection",
    "signage_status",
  ]);
  async function call(name, args = {}, reject = false) {
    const res = await client.callTool({ name, arguments: args });
    assert.equal(!!res.isError, reject, name);
    if (reject) return;
    const text = res.content[0].text;
    assert.doesNotMatch(
      text,
      /서울바른치과|02-0000-0000|연습용 치과|Pretendard|practice:|심볼|\.ai\b|\.png\b|uuid|data:image/i
    );
    return JSON.parse(text);
  }
  const info = await call("signage_status");
  assert.equal(info.privatePanel, false);
  assert.equal(info.autoLaunch, false);
  const { selection } = await call("signage_selection", { practice: true });
  const plan = await call("signage_plan_edit", {
    selection,
    prompt: "상호를 5% 키우고 로고는 10% 줄여 줘. 전화번호는 오른쪽 3mm 옮겨 줘.",
  });
  assert.equal(plan.needsIllustrator, false);
  assert.equal(plan.actions.length, 3);
  const result = await call("signage_apply", { ticket: plan.ticket });
  assert.deepEqual(result, { operation: "practice", practice: true, illustrator: false, filesCreated: 0 });
  await call("signage_apply", { ticket: plan.ticket }, true);
  const trial = await call("signage_plan_new", {
    form: {
      category: "dental_clinic",
      businessName: "서울바른치과",
      productionWidthMm: 4000,
      productionHeightMm: 900,
    },
  });
  assert.equal(trial.needsIllustrator, true);
  assert.deepEqual(await call("signage_clear"), { cleared: true });
  await call("signage_apply", { ticket: trial.ticket }, true);
  await call("execute_jsx", { code: "return 1" }, true);
  assert.deepEqual(readdirSync(home), []);
  console.log(
    JSON.stringify(
      {
        server: id,
        transport: "stdio",
        packaged: true,
        tools,
        privatePanel: false,
        developerKeyAdapters: false,
        autoLaunch: false,
        toolsTested: tools.length,
        actions: plan.actions.length,
        practice: result,
        duplicateBlocked: true,
        cancelledBlocked: true,
        rawScriptBlocked: true,
      },
      null,
      2
    )
  );
} finally {
  await client.close();
  rmSync(home, { force: true, recursive: true });
}
