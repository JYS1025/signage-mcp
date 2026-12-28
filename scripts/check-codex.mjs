// Exercise a real Codex thread with local simulated responses and a temporary profile.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { once } from "node:events";
import { PNG } from "pngjs";
import { root, scratch, bundleKey, fileHash } from "./workspace.mjs";
import { offlineConversation, prepareQuestion, questions } from "./mock-conversation.mjs";
import { skillFixtures } from "./skill-fixtures.mjs";
import { inspectChat } from "./check-chat-package.mjs";
import {
  chatConfigs,
  setupChat,
  server,
  tools as basicTools,
  kitTools,
  learningTools,
} from "./chat-workspace.mjs";

// Compare the exact synthetic previews featured in the README with the live tool response.
const evidence = join(root, "docs/evidence/chat");
const { pngSha256 } = JSON.parse(readFileSync(join(evidence, "checks.json"), "utf8"));
const previews = {
  signage_plan_edit: ["before.png", "after.png"],
  signage_plan_new: ["new.png"],
  signage_references: ["reference.png"],
};
const home = scratch("signage-codex");
const github = process.argv[2] === "--github";
const learning = process.argv[2] === "--learning" || github;
const packed = process.argv[2] === "--packaged" || process.argv[2] === "--learning";
const tools = learning ? learningTools : packed ? kitTools : basicTools;
if (packed ? ![3, 5].includes(process.argv.length) : process.argv.length !== (github ? 3 : 2))
  throw Error("verify:chat [Mac ZIP 경로] [Windows ZIP 경로]");
let published = false,
  cwd = join(home, "간판 채팅"),
  packages;
if (github) {
  // Never open an installed Chat or use its References. Reproduce the checkout in the temporary test home.
  const base = join(home, "간판 연습", "signage-mcp");
  const { checkModel, modelDir } = await import("./prepare-vision.mjs");
  const { installLearning, verifyConnection } = await import("./setup-learning.mjs");
  const model = checkModel(modelDir());
  for (const p of [
    "package.json",
    "dist/src",
    "assets/fonts",
    "jsx",
    "scripts/chat-workspace.mjs",
    "scripts/update.mjs",
  ])
    cpSync(join(root, p), join(base, p), { recursive: true });
  mkdirSync(join(base, ".work"));
  for (const p of ["node_modules", ".work/mcp"]) symlinkSync(join(root, p), join(base, p), "junction");
  const setup = await installLearning(base, async () => {
    const dest = join(base, ".work", "vision-v1");
    cpSync(model, dest, { recursive: true });
    checkModel(dest);
  });
  cwd = setup.chat;
  assert.equal(setup.existing, false);
  assert.equal(await verifyConnection(base), learningTools.length);
  assert(!existsSync(join(base, ".codex")));
  assert(!existsSync(join(base, "References")));
} else if (packed) {
  const mac = inspectChat(home, false, process.argv[3], learning);
  const windows = inspectChat(home, true, process.argv[4], learning);
  if (learning) {
    const { checkModel } = await import("./prepare-vision.mjs");
    for (const kit of [mac, windows]) checkModel(join(kit.base, "vision"));
  }
  cwd = mac.chat;
  published = mac.published;
  packages = { "mac-arm64": mac.info, "windows-x64": windows.info };
} else {
  mkdirSync(cwd);
  setupChat(cwd, chatConfigs(process.execPath, root));
}
const fixture = await offlineConversation();
const offline = "http://127.0.0.1:1";
writeFileSync(
  join(home, "config.toml"),
  [
    'model_provider = "offline-test"',
    'model = "offline"',
    "check_for_update_on_startup = false",
    "[analytics]",
    "enabled = false",
    "[projects." + JSON.stringify(cwd) + "]",
    'trust_level = "trusted"',
    "[model_providers.offline-test]",
    'name = "Local"',
    'base_url = "' + fixture.url + '"',
    'wire_api = "responses"',
  ].join("\n")
);
const cli = spawn("codex", ["app-server", "--strict-config", "--stdio"], {
  cwd,
  env: {
    HOME: home,
    USERPROFILE: home,
    CODEX_HOME: home,
    PATH: process.env.PATH,
    SystemRoot: process.env.SystemRoot,
    LANG: "en_US.UTF-8",
    HTTPS_PROXY: offline,
    HTTP_PROXY: offline,
    NO_PROXY: "127.0.0.1,localhost",
  },
  stdio: ["pipe", "pipe", "inherit"],
});
const lines = createInterface({ input: cli.stdout })[Symbol.asyncIterator]();
const timer = setTimeout(() => cli.kill(), learning ? 150000 : 60000);
const send = (data) => cli.stdin.write(JSON.stringify(data) + "\n");
let next = 0;
async function request(method, params) {
  const id = ++next;
  send({ id, method, params });
  while (true) {
    const line = await lines.next();
    if (line.done) throw Error("Codex 연결이 종료됐습니다. CLI 버전과 실행 경로를 확인하세요.");
    const message = JSON.parse(line.value);
    if (message.method) {
      if (message.id !== undefined) throw Error("예상하지 않은 Codex 요청을 중단했습니다.");
      continue;
    }
    assert.equal(message.id, id);
    assert(!message.error, message.error?.message);
    return message.result;
  }
}
try {
  cli.stdin.on("error", () => {});
  await once(cli, "spawn");
  const init = await request("initialize", {
    clientInfo: { name: "signage-proof", version: "1.0.0" },
    capabilities: { experimentalApi: true },
  });
  send({ method: "initialized" });
  const { thread } = await request("thread/start", { cwd, ephemeral: true });
  const threadId = thread.id;
  const { data } = await request("mcpServerStatus/list", { threadId, serverName: server });
  assert.equal(data.length, 1);
  assert.equal(data[0].name, server);
  assert.equal(data[0].runtimeStatus, "connected");
  assert.deepEqual(Object.keys(data[0].tools).sort(), [...tools].sort());
  if (learning)
    assert.deepEqual(data[0].tools.signage_local_skills.inputSchema.properties.format.enum, [
      "png",
      "ai",
      "pdf",
      "illustrator",
    ]);
  if (learning) {
    const local = await call("signage_update", { action: "status" });
    assert.deepEqual(local, { stage: "ready", version: "0.8.0", restart: false });
    await call("signage_update", { action: "status", url: "https://example.invalid" }, 0, true);
  }

  async function call(tool, args = {}, pictures = 0, fail = false) {
    const response = await request("mcpServer/tool/call", { threadId, server, tool, arguments: args });
    assert.equal(!!response.isError, fail, tool);
    const [message, ...images] = response.content;
    assert.equal(message.type, "text");
    assert.equal(images.length, pictures);
    assert.doesNotMatch(message.text, /서울바른치과|02-0000-0000|data:image|\.ai\b|base64/i);
    if (fail) return;
    const decoded = images.map((img, index) => {
      assert.equal(img.type, "image");
      assert.equal(img.mimeType, "image/png");
      const bytes = Buffer.from(img.data, "base64");
      const filename = previews[tool][index];
      assert.equal(fileHash(join(evidence, filename)), pngSha256[filename], filename);
      assert.equal(createHash("sha256").update(bytes).digest("hex"), pngSha256[filename], filename);
      const { width, height, data } = PNG.sync.read(bytes);
      assert.equal(width, 1200);
      if (tool === "signage_references") assert(height >= 250 && height <= 290);
      else assert.equal(height, 270);
      return data;
    });
    if (pictures === 2) assert(!decoded[0].equals(decoded[1]));
    return JSON.parse(message.text);
  }
  const status = await call("signage_status");
  assert(!status.privatePanel && !status.autoLaunch);
  const { selection } = await call("signage_selection", { practice: true });
  const plan = await call(
    "signage_plan_edit",
    {
      selection,
      includePreview: true,
      prompt: "상호를 5% 키우고 로고는 10% 줄여 줘. 전화번호는 오른쪽 3mm 옮겨 줘.",
    },
    2
  );
  assert.equal(plan.practice, true);
  assert.equal(plan.actions.length, 3);
  const practice = await call("signage_apply", { ticket: plan.ticket });
  assert.deepEqual(practice, { operation: "practice", practice: true, illustrator: false, filesCreated: 0 });
  await call("signage_apply", { ticket: plan.ticket }, 0, true);
  const draft = await call(
    "signage_plan_new",
    {
      form: {
        category: "dental_clinic",
        businessName: "서울바른치과",
        productionWidthMm: 4000,
        productionHeightMm: 900,
      },
      includePreview: true,
    },
    1
  );
  assert.equal(draft.needsIllustrator, true);
  assert.equal((await call("signage_clear")).cleared, true);
  const references = await call(
    "signage_references",
    { category: "dental_clinic", kind: "wall", includePreview: true, take: 1 },
    1
  );
  assert.equal(references.matched, 5);
  assert.equal(references.total, 20);
  const study = await call("signage_study", { category: "dental_clinic", kind: "wall" });
  assert(study.candidates.includes("palette") && !study.applied && !study.canPublish);
  // The previously distributed kit has no cross-sector comparison.
  if (!published || learning) {
    assert.equal(study.comparison.total, 8);
    assert.equal(study.comparison.matches.find((m) => m.key === "logo").matched, 8);
    assert.equal(study.comparison.matches.find((m) => m.key === "palette").matched, 0);
  }
  assert.equal(fixture.steps(), 0);
  const conversation = [];
  async function chat(text) {
    const { turn } = await request("turn/start", { threadId, input: [{ type: "text", text, text_elements: [] }] });
    const calls = [];
    for (;;) {
      const line = await lines.next();
      assert(!line.done, "Codex 대화가 중단됐습니다.");
      const { id, method, params } = JSON.parse(line.value);
      assert.equal(id, undefined, "예상하지 않은 호스트 요청입니다.");
      if (method === "item/completed" && params.item.type === "mcpToolCall") {
        assert.equal(params.item.server, server);
        assert.equal(params.item.status, "completed");
        assert(!params.item.mcpAppUi);
        calls.push(params.item.tool);
      }
      if (method === "turn/completed") {
        assert.equal(params.turn.id, turn.id);
        assert.equal(params.turn.status, "completed");
        break;
      }
    }
    conversation.push(calls);
  }
  for (const text of questions) await chat(text);
  assert.deepEqual(conversation, [["signage_selection", "signage_plan_edit"], ["signage_apply"]]);
  assert.equal(fixture.steps(), 5);
  let localStudy, revisionCycle, artworkStudy;
  if (packed || github) {
    // Simulate the parent's local inspection in a freshly unzipped, isolated, synthetic test only.
    const library = join(dirname(cwd), "References"),
      folder = join(library, "치과");
    assert.deepEqual(readdirSync(folder), []);
    skillFixtures(folder);
    const original = bundleKey(folder);
    await chat(prepareQuestion);
    const folders = readdirSync(library).filter((f) => /^검토-\d{4}-\d{4}$/u.test(f.normalize("NFC")));
    assert.equal(folders.length, 1);
    const target = join(library, folders[0]);
    const read = (name) => readFileSync(join(target, name), "utf8");
    assert(!existsSync(join(target, "library.sqlite")));
    const code = read("목록.txt").match(/검토번호 (\d{6})/)[1];
    await chat("검토번호 " + code + ". 1, 2, 3, 4, 5, 6번만 분석에 써도 돼. 규칙 후보만 만들어 줘.");
    assert(!existsSync(join(target, "DesignSkills")));
    if (!published || learning) {
      assert.match(read("후보.txt"), /검토표에서 함께 볼 그림/);
      assert.match(read("후보.txt"), /값이 다른 그림 +6번 +미확인 +없음/);
    }
    const pin = read("후보.txt").match(/저장번호 (\d{6})/)[1];
    assert.notEqual(pin, code);
    await chat(
      "저장번호 " +
        pin +
        (learning
          ? ". 상호 너비와 배경 밝기, 정보 위계만 디자인 스킬로 저장해 줘."
          : ". 상호 너비와 배경 밝기 두 가지만 디자인 스킬로 저장해 줘.")
    );
    assert.match(read("내-디자인-스킬.txt"), /6건/);
    if (learning) {
      assert.equal(
        read("내-디자인-스킬.txt").trim().split(/\r?\n/).at(-1),
        `방금 만든 치과 벽면 간판 시안을 ${folders[0].normalize("NFC")}에 저장한 규칙과 비교해 줘. 적용하지 마.`
      );
    }
    const [skill] = readdirSync(join(target, "DesignSkills"));
    assert.match(read(join("DesignSkills", skill, "SKILL.md")), /별도 확인/);
    const approved = JSON.parse(read(join("DesignSkills", skill, "rules.json")));
    assert.deepEqual(approved.record.keys, ["width", "tone"]);
    assert.equal(approved.evidence.length, 6);
    assert.equal(approved.evidence.filter((e) => e.split === "검증").length, 2);
    assert.equal(bundleKey(folder), original);
    assert.equal(fixture.steps(), 11);
    assert.deepEqual(conversation.slice(2), Array(3).fill(["signage_local_skills"]));
    localStudy = {
      syntheticInputs: 6,
      heldOut: 2,
      selected: approved.record.keys,
      ...(learning ? { selectedVisual: ["emphasis"] } : {}),
      unchanged: true,
      referenceImagesSent: 0,
      globalInstallation: false,
    };
    if (learning) {
      const guide = folders[0].normalize("NFC");
      assert.deepEqual(
        JSON.parse(read("visual.json")).rules.map((r) => r.key),
        ["emphasis"]
      );
      const { learningCycle } = await import("./learning-cycle.mjs");
      revisionCycle = await learningCycle({
        root: library,
        guide,
        send: async (tool, args, question) => {
          fixture.plan(tool, args, question);
          await chat(question);
          assert.deepEqual(conversation.at(-1), [tool]);
          return fixture.observed();
        },
      });
      assert.equal(bundleKey(folder), original);
      const { verifyDrawings } = await import("./artwork-fixtures.mjs");
      artworkStudy = await verifyDrawings(library, call);
    }
  }
  assert(!existsSync(join(home, "Signage-Illustrator")));
  console.log(
    JSON.stringify(
      {
        codex: init.userAgent.split(" ")[0],
        ...(github ? { installation: "source-learning", isolatedWorkspace: true } : {}),
        packages,
        ...(learning ? { maintenance: { version: "0.8.0", offlineStatus: true, customURLRejected: true } } : {}),
        localStudy,
        artworkStudy,
        revisionCycle,
        server,
        tools,
        status,
        actions: plan.actions,
        practice,
        duplicateBlocked: true,
        directPngs: 4,
        examples: {
          total: references.total,
          dentalWalls: references.matched,
          paletteCandidate: true,
          applied: study.applied,
        },
        offlineConversation: {
          mockResponses: fixture.steps(),
          turns: conversation,
          beforeAfterImages: 2,
          customUI: false,
        },
        draftCleared: true,
        externalModelCalls: 0,
        illustratorTested: false,
      },
      null,
      2
    )
  );
} finally {
  fixture.close();
  clearTimeout(timer);
  cli.stdin.end();
  if (cli.pid && cli.exitCode === null && cli.signalCode === null) {
    const exited = once(cli, "exit");
    cli.kill();
    await exited;
  }
}
