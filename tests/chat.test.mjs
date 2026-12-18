import test from "node:test";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { root, scratch } from "../scripts/workspace.mjs";
import { chatConfigs, server, setupChat, tools } from "../scripts/chat-workspace.mjs";

function sample() {
  const home = scratch("chat-test"),
    project = join(home, "간판용 프로젝트");
  mkdirSync(project);
  const config = chatConfigs(process.execPath, root);
  return { home, project, config };
}
test("채팅 설치는 프로젝트 안에 세 파일만 쓰고 다시 실행하면 동일한 구성을 유지한다", () => {
  const { home, project, config } = sample();
  assert.equal(setupChat(project, config), 3);
  assert.equal(setupChat(project, config), 0);
  assert.deepEqual(readdirSync(home), ["간판용 프로젝트"]);
  assert.deepEqual(
    readdirSync(project, { recursive: true })
      .filter((n) => /json$|toml$/.test(n))
      .map((n) => n.replaceAll("\\", "/"))
      .sort(),
    Object.keys(config).sort()
  );
  const toml = readFileSync(join(project, ".codex/config.toml"), "utf8");
  assert(toml.includes("tool_timeout_sec = 180"));
  assert(toml.includes("enabled_tools = " + JSON.stringify(tools)));
  for (const txt of Object.values(config))
    assert.doesNotMatch(txt, /--panel|--subscription|_TOKEN|API_KEY|http:\/\//i);
});

test("이미 있는 다른 설정과 상위 링크는 보존하고 일부 설정도 미리 쓰지 않는다", () => {
  const { home, project, config } = sample();
  const existing = join(project, ".agents/mcp_config.json");
  const parent = join(project, ".agents");
  mkdirSync(parent);
  writeFileSync(existing, '{"other":1}');
  assert.throws(() => setupChat(project, config), /기존 설정/);
  assert.equal(readFileSync(existing, "utf8"), '{"other":1}');
  assert.deepEqual(readdirSync(project), [".agents"]);
  rmSync(parent, { recursive: true });
  symlinkSync(home, parent, "dir");
  assert.throws(() => setupChat(project, config), /링크/);
  assert.throws(() => setupChat(project, { "../outside": "x" }), /경로/);
  assert(!existsSync(join(home, "mcp_config.json")));
  assert.deepEqual(readdirSync(project), [".agents"]);
});

for (const key of [".mcp.json", ".agents/mcp_config.json"]) {
  test(key + "의 실행 명령으로 여덟 도구·연습 전후 PNG·새 시안·취소를 격리 검증한다", async (t) => {
    const { home, project, config } = sample();
    setupChat(project, config);
    const spec = JSON.parse(readFileSync(join(project, key), "utf8")).mcpServers[server];
    assert.equal(spec.timeout ?? spec.timeoutSeconds * 1000, 180000);
    assert.equal(spec.env.ILLUSTRATOR_AUTO_LAUNCH, "false");
    const client = new Client({ name: "local-chat", version: "1.0.0" });
    t.after(async () => client.close());
    await client.connect(
      new StdioClientTransport({
        command: spec.command,
        args: spec.args,
        cwd: project,
        env: { ...spec.env, HOME: home, USERPROFILE: home },
        stderr: "ignore",
      })
    );
    const inventory = (await client.listTools()).tools;
    assert.deepEqual(inventory.map((t) => t.name).sort(), [...tools].sort());
    assert.match(client.getInstructions(), /자동 재시도 금지/);
    const call = async (name, args = {}, count = 0, failed = false) => {
      const result = await client.callTool({ name, arguments: args });
      assert.equal(!!result.isError, failed, name);
      const [text, ...images] = result.content;
      assert.equal(images.length, count);
      assert.doesNotMatch(
        text.text,
        /서울바른치과|02-0000-0000|chatImages|data:image|\.ai\b|USERPROFILE|practice:sample/i
      );
      if (failed) return;
      const views = images.map((b) => {
        assert.equal(b.type, "image");
        assert.equal(b.mimeType, "image/png");
        const png = PNG.sync.read(Buffer.from(b.data, "base64"));
        assert.equal(png.width, 1200);
        if (name === "signage_references") assert(png.height >= 250 && png.height <= 290);
        else assert.equal(png.height, 270);
        return png.data;
      });
      if (count === 2) assert(!views[0].equals(views[1]));
      return JSON.parse(text.text);
    };
    const { selection } = await call("signage_selection", { practice: true });
    const plan = await call(
      "signage_plan_edit",
      {
        selection,
        edits: [
          { key: "B", scale: 105 },
          { key: "A", scale: 90 },
          { key: "C", dxMm: 3 },
        ],
        includePreview: true,
      },
      2
    );
    assert.equal(plan.previewSource, "local-practice-before-after");
    assert.equal(plan.practice, true);
    assert.equal((await call("signage_apply", { ticket: plan.ticket })).filesCreated, 0);
    await call("signage_apply", { ticket: plan.ticket }, 0, true);
    const form = {
      category: "dental_clinic",
      businessName: "서울바른치과",
      productionWidthMm: 4000,
      productionHeightMm: 900,
    };
    const draft = await call("signage_plan_new", { form, includePreview: true }, 1);
    const refs = await call(
      "signage_references",
      { form, category: "dental_clinic", kind: "wall", tone: "light", tint: "blue", includePreview: true },
      3
    );
    assert.equal(refs.total, 20);
    assert.equal(refs.matched, 5);
    assert(
      refs.items.every(
        (item, i, a) =>
          item.kind === "wall" &&
          item.category === form.category &&
          item.mood === "clean" &&
          (!i || item.similarity <= a[i - 1].similarity)
      )
    );
    assert.equal((await call("signage_references", { category: "academy" })).matched, 6);
    const discovery = await call("signage_study");
    assert(discovery.groups.some((g) => g.kind === "wall" && g.count === 5));
    const wide = await call("signage_study", { category: form.category });
    assert(!wide.candidates.includes("palette"));
    assert.equal(wide.tests.find((t) => t.key === "palette").exceptions, 3);
    assert.equal(wide.comparison.total, 12);
    assert.equal(wide.comparison.matches.find((m) => m.key === "logo").matched, 12);
    assert(!wide.comparison.matches.some((m) => m.key === "palette"));
    const walls = await call("signage_study", { category: form.category, kind: "wall" });
    const tone = walls.tests.find((t) => t.key === "palette");
    assert.equal(walls.canPublish, false);
    assert.equal(walls.applied, false);
    assert.equal(walls.source, "synthetic");
    assert(tone.pass && tone.train === 3 && tone.check === 2);
    assert.equal(walls.comparison.total, 8);
    assert.equal(walls.comparison.matches.find((m) => m.key === "logo").matched, 8);
    assert.equal(walls.comparison.matches.find((m) => m.key === "palette").matched, 0);
    assert.equal((await call("signage_study", { category: form.category, mood: "clean" })).comparison.total, 4);
    const short = await call("signage_study", { category: "hospital" });
    assert.equal(short.comparison, null);
    assert.equal(short.missing, 2);
    assert.equal(short.candidates.length, 0);
    for (const [tool, args] of [
      ["signage_study", { kind: "wall" }],
      ["signage_study", { source: "local" }],
      ["signage_references", { path: home }],
      ["signage_references", { take: 4 }],
    ])
      await call(tool, args, 0, true);
    assert.deepEqual(readdirSync(home), ["간판용 프로젝트"]);

    assert.equal(draft.previewSource, "local-brief");
    assert.equal(draft.needsIllustrator, true);
    assert.equal((await call("signage_clear")).cleared, true);
    await call("signage_apply", { ticket: draft.ticket }, 0, true);
    await call("signage_plan_new", { form, includePreview: "yes" }, 0, true);
    assert(!existsSync(join(home, "Signage-Illustrator")));
  });
}

test("채팅용 서버는 앱·인증 모드와 임의 인수를 거부한다", () => {
  const { home, config } = sample();
  const { command, args } = JSON.parse(config[".mcp.json"]).mcpServers[server];
  assert.equal(args[0], join(root, "dist/src/illustrator/chat.js"));
  for (const flags of [
    ["--panel", home],
    ["--subscription", "claude"],
    ["--exec", "script"],
  ]) {
    const call = spawnSync(command, [...args, ...flags], {
      cwd: home,
      env: { HOME: home, USERPROFILE: home, PATH: process.env.PATH },
      timeout: 15000,
      encoding: "utf8",
    });
    assert.equal(call.status, 1);
    assert.match(call.stderr, /추가 실행 옵션/);
    assert.equal(call.stdout, "");
  }
  assert.deepEqual(readdirSync(home), ["간판용 프로젝트"]);
});

test("프로젝트의 기본 실행은 화면을 열지 않고 stdio로 채팅 도구를 제공한다", async (t) => {
  const { home } = sample();
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  assert.equal(pkg.main, "dist/src/illustrator/chat.js");
  const client = new Client({ name: "entry-test", version: "1" });
  t.after(async () => client.close());
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ["."],
      cwd: root,
      env: { HOME: home, USERPROFILE: home },
      stderr: "ignore",
    })
  );
  assert.deepEqual((await client.listTools()).tools.map((t) => t.name).sort(), [...tools].sort());
  assert.deepEqual(readdirSync(home), ["간판용 프로젝트"]);
});
