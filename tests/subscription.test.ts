import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { Assistant, fieldValues } from "../src/desktop/agent.js";
import { Vault } from "../src/desktop/vault.js";
import { parseKorean, example } from "../src/brief.js";
import { exchange, Review } from "../src/subscription/exchange.js";
import { names } from "../src/illustrator/session.js";

const preview = readFileSync("examples/dental/v002/preview-1200.png");
const form = fieldValues({ ...parseKorean(example), phone: "02-0000-0000" });
const prompt = "로고를 10% 줄이기";
const suggestion = { summary: "로고를 조금 줄여요.", changes: { logoPercent: 90 } };
const codeOf = (s: string) => {
  const m = /\b[a-f0-9]{32}\b/.exec(s);
  assert(m);
  return m[0];
};
function setup(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "signage-account-"));
  const cipher = {
    enabled: () => true,
    encrypt: (s: string) => Buffer.from(s).reverse(),
    decrypt: (b: Buffer) => b.reverse().toString(),
  };
  const vault = new Vault(dir, cipher);
  const requests: string[] = [];
  const agent = new Assistant(
    vault,
    async (url) => {
      requests.push(url);
      throw Error("network off");
    },
    async () => {
      throw Error("browser off");
    },
    async () => ({ form, png: preview })
  );
  t.after(() => {
    agent.cancel();
    rmSync(dir, { recursive: true, force: true });
    assert.deepEqual(requests, []);
  });
  return { vault, agent, dir, cipher };
}
test("이전 계정에 세 키가 있어도 새 기본 경로는 ChatGPT 로그인만 허용하고 키 선택·저장·추론을 거부한다", async (t) => {
  const { vault, agent } = setup(t);
  const data = vault.read();
  data.selected = "claude";
  for (const p of ["openai", "claude", "gemini"] as const) data.keys[p] = "shouldneveruse-thisvalue-" + p;
  vault.write(data);
  const state = agent.state();
  assert.equal(state.selected, "chatgpt");
  assert.equal(Object.values(state.ready).some(Boolean), false);
  assert(!JSON.stringify(state).includes("shouldneveruse"));
  for (const p of ["openai", "claude", "gemini"] as const) {
    await assert.rejects(agent.select(p));
    assert(!("connect" in agent));
    await assert.rejects(agent.list());
  }
  await agent.selectApp("claude", "mcp");
  assert.equal(agent.state().selected, "claude");
  assert.equal(agent.state().ready.claude, false);
  const choices = await agent.list();
  assert.deepEqual(
    choices.list.map((x) => x.id),
    ["mcp", "copy"]
  );
  await assert.rejects(agent.prepare({ form, prompt, service: "claude", model: "claude-api" }));
  const x = await agent.prepare({ form, prompt, service: "claude", model: "mcp" });
  await assert.rejects(agent.submit(x.id));
  await agent.leaveApp();
  assert.equal(agent.state().selected, "chatgpt");
  assert.deepEqual(vault.read().keys, data.keys);
  await agent.disconnect("claude");
  assert(!vault.read().keys.claude && vault.read().keys.gemini);
});
test("두 채팅 앱의 직접 전달은 준비한 문구만 내보내며 명시적 검토 전에는 내용을 바꾸지 않는다", async (t) => {
  const { agent, dir, cipher } = setup(t);
  for (const service of ["claude", "gemini"] as const) {
    await agent.selectApp(service, "copy");
    assert.equal(new Vault(dir, cipher).read().official, service);
    const catalog = await agent.list();
    assert.equal(catalog.choice, "copy");
    const item = await agent.prepare({ service, model: "copy", form, prompt });
    assert.throws(() => agent.transfer(item.id));
    const started = await agent.begin(item.id);
    assert.equal(started.mode, "copy");
    assert(!started.image);
    const transfer = agent.transfer(item.id);
    assert.equal(transfer.sentence(), item.text);
    assert.doesNotMatch(transfer.sentence(), /서울바른치과|02-0000-0000/);
    assert.throws(() => transfer.picture());
    await assert.rejects(agent.submit(item.id, undefined, "not-json"));
    await assert.rejects(
      agent.submit(item.id, undefined, JSON.stringify({ summary: "바꿔요", changes: { phone: "02-1111-1111" } }))
    );
    const result = (await agent.submit(
      item.id,
      (target, result) => ({ target, result }),
      JSON.stringify(suggestion)
    )) as any;
    assert.deepEqual(result.target, { service, model: "copy" });
    assert.equal(result.result.next.logoPercent, 90);
    assert.equal(form.logoPercent, 100);
    await assert.rejects(agent.submit(item.id, undefined, JSON.stringify(suggestion)));
  }
});
test("로컬 검토의 최초 확인·기간·서비스를 묶고 다른 서비스와 이중 수신, 이중 답변, 재사용을 차단한다", async (t) => {
  let now = 2000;
  const review = new Review(
    "claude",
    "mcp",
    { text: "승인한 값", accept: (raw) => JSON.parse(raw) },
    3000,
    () => now
  );
  t.after(() => review.close());
  assert.throws(() => review.sentence());
  await review.start();
  const code = codeOf(review.sentence());
  await assert.rejects(exchange("gemini", code, { kind: "brief" }));
  await assert.rejects(exchange("claude", code, { kind: "reply", proposal: suggestion }));
  await assert.rejects(exchange("claude", "../wrong", { kind: "brief" }));
  const attempts = await Promise.allSettled([
    exchange("claude", code, { kind: "brief" }),
    exchange("claude", code, { kind: "brief" }),
  ]);
  assert.equal(attempts.filter((a) => a.status === "fulfilled").length, 1);
  assert.equal(review.status().stage, "opened");
  assert.throws(() => review.manual("{}"));
  const returned = await exchange("claude", code, { kind: "reply", proposal: suggestion });
  assert.equal(returned.kind, "received");
  await assert.rejects(exchange("claude", code, { kind: "reply", proposal: suggestion }));
  now = 3000;
  assert.throws(() => review.take());
  assert.equal(review.status().stage, "expired");
});
test("취소와 서비스 변경은 준비 중인 연결 문장을 폐기한다. 승인된 채팅 이미지만 복사할 수 있다", async (t) => {
  const { agent } = setup(t);
  await agent.selectApp("claude", "mcp");
  await agent.list();
  const q = { service: "claude", model: "mcp", form, prompt };
  const first = await agent.prepare(q);
  await agent.begin(first.id);
  const code = codeOf(agent.transfer(first.id).sentence());
  agent.cancel(first.id);
  await assert.rejects(exchange("claude", code, { kind: "brief" }));
  const again = await agent.prepare(q);
  await agent.begin(again.id);
  agent.cancel(first.id);
  const next = codeOf(agent.transfer(again.id).sentence());
  assert.notEqual(code, next);
  await agent.selectApp("gemini", "copy");
  await assert.rejects(exchange("claude", next, { kind: "brief" }));
  await agent.list();
  const pic = await agent.prepare({
    ...q,
    service: "gemini",
    model: "copy",
    image: { id: "sample", version: "v002" },
  });
  await agent.begin(pic.id);
  assert.deepEqual(agent.transfer(pic.id).picture(), preview);
  agent.cancel();
  assert.throws(() => agent.transfer(pic.id));
});
for (const service of ["claude", "gemini"] as const)
  test(service + " 공식 앱용 MCP에서 별도 프로세스가 요청과 미리보기를 받고 검증된 제안만 전달한다", async (t) => {
    const { agent, dir } = setup(t);
    await agent.selectApp(service, "mcp");
    await agent.list();
    const ticket = await agent.prepare({
      service,
      model: "mcp",
      form,
      prompt,
      image: { id: "sample", version: "v002" },
    });
    const client = new Client({ name: "studio-mcp-clients", version: "1" });
    t.after(() => client.close());
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [resolve("dist/src/illustrator/server.js"), "--subscription", service],
        env: { HOME: dir, USERPROFILE: dir },
        cwd: dir,
        stderr: "ignore",
      })
    );
    assert.deepEqual(
      (await client.listTools()).tools.map((x) => x.name).sort(),
      [...names, "signage_request", "signage_reply"].sort()
    );
    await agent.begin(ticket.id);
    const session = agent.transfer(ticket.id);
    const sentence = session.sentence();
    assert(!sentence.includes(prompt) && !sentence.includes("서울바른치과"));
    const code = codeOf(sentence);
    const call = (name: string, args: Record<string, unknown>) => client.callTool({ name, arguments: args });
    const got = await call("signage_request", { code });
    assert(!got.isError);
    assert.deepEqual(got.content, [
      { type: "text", text: (got.content as any)[0].text },
      { type: "image", mimeType: "image/png", data: preview.toString("base64") },
    ]);
    assert((got.content as any)[0].text.includes(prompt));
    assert((await call("signage_request", { code })).isError);
    assert((await call("signage_reply", { code, proposal: { script: "attempt()" } })).isError);
    assert(
      (await call("signage_reply", { code, proposal: { summary: "임의", changes: { phone: "02-1111-1111" } } }))
        .isError
    );
    assert.equal(session.status().stage, "opened");
    assert(!(await call("signage_reply", { code, proposal: suggestion })).isError);
    assert.equal(session.status().stage, "ready");
    const result = (await agent.submit(ticket.id)) as any;
    assert.deepEqual(result.changed, ["logoPercent"]);
    assert.equal(result.next.logoPercent, 90);
    assert((await call("signage_reply", { code, proposal: suggestion })).isError);
    await assert.rejects(agent.submit(ticket.id));
  });

test("수신 대기 중 즉시 닫은 요청은 열리거나 취소된 뒤에 남지 않는다", async () => {
  const session = new Review("gemini", "mcp", { text: "예시", accept: JSON.parse }, Date.now() + 10000);
  const starting = session.start();
  session.close();
  await assert.rejects(starting);
  assert.equal(session.status().stage, "expired");
  assert.throws(() => session.sentence());
});
