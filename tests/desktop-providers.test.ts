import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ReadableStream } from "node:stream/web";
import { example, parseKorean } from "../src/brief.js";
import { Assistant, asBrief, fieldValues, interpret, message, type Question } from "../src/desktop/agent.js";
import { infer, parseModels, choose, readResponses, listModels } from "../src/desktop/providers.js";
import { randomUUID } from "node:crypto";
import { Vault, activeService } from "../src/desktop/vault.js";
import { direct, DeskError, type Http } from "../src/desktop/network.js";

const samples = {
  chatgpt: {
    models: [
      { slug: "hidden", visibility: "hide" },
      { slug: "mock-model", display_name: "Plan model", visibility: "list" },
      { slug: "second", visibility: "list" },
    ],
  },
};
const form = fieldValues({ ...parseKorean(example), phone: "02-0000-0000" });
const png = readFileSync("examples/dental/v002/preview-1200.png");
const answer = JSON.stringify({
  summary: "심볼을 줄이고 상호 간격을 늘립니다.",
  changes: { logoPercent: 88, tracking: 35 },
});
const question: Question = {
  form,
  service: "chatgpt",
  model: "mock-model",
  prompt: "로고를 줄이고 간격을 넓혀줘",
};
const fake = "not-a-working-credential";
const events = JSON.stringify({ type: "response.output_text.delta", delta: answer });
function sse(parts: string[], streamed = false) {
  const body = parts.map((s) => "data: " + s + "\r\n\r\n").join("");
  if (!streamed) return new Response(body);
  const bytes = Buffer.from(body);
  return new Response(
    new ReadableStream({
      start(c) {
        for (const byte of bytes) c.enqueue(Uint8Array.of(byte));
        c.close();
      },
    })
  );
}
const completed = JSON.stringify({ type: "response.completed", response: { status: "completed" } });
function fixture(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(), "studio-models-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  // This volatile test cipher is injected into a temporary folder. Production uses OS-backed Electron safeStorage.
  const vault = new Vault(home, {
    enabled: () => true,
    encrypt: (x) => Buffer.from(x).reverse(),
    decrypt: (x) => x.reverse().toString(),
  });
  const requests: { url: string; init: RequestInit }[] = [];
  // Synthetic pre-authorized account, no developer key and no live identity.
  const data = vault.read();
  const id = randomUUID();
  data.current = id;
  data.accounts.push({
    id,
    client: "local",
    subject: "parent",
    welcomed: true,
    tokens: {
      access: fake,
      refresh: "local-session",
      idToken: "local-id",
      expiresAt: Date.now() + 3600000,
      scopes: ["chatgpt.tokens.use.direct"],
    },
  });
  vault.write(data);
  const http: Http = async (url, init) => {
    requests.push({ url, init });
    assert.equal(new URL(url).origin, "https://api.openai.com");
    assert.equal(new Headers(init.headers).get("Authorization"), "Bearer " + fake);
    return init.method === "POST" ? sse([events, completed, "[DONE]"], true) : Response.json(samples.chatgpt);
  };
  const assistant = new Assistant(
    vault,
    http,
    async () => assert.fail("브라우저 호출 금지"),
    async () => ({ png, form })
  );
  return { assistant, requests, vault };
}

test("ChatGPT가 표시한 모델 순서를 유지하고 중복·숨김·잘못된 모델을 거른다", () => {
  const models = parseModels({ models: [...samples.chatgpt.models, ...samples.chatgpt.models] });
  assert.deepEqual(
    models.map((m) => m.id),
    ["mock-model", "second"]
  );
  assert.equal(choose(models).id, "mock-model");
  assert.equal(choose(models, "second").id, "second");
  assert.equal(choose(models, "unknown").id, "mock-model");
  assert.throws(() => parseModels({ models: [{ slug: "../../steal", visibility: "list" }] }));
  assert.deepEqual(activeService.options, ["chatgpt", "claude", "gemini"]);
});
test("ChatGPT 구독은 허용한 모델·응답 주소에만 인증 정보를 헤더로 보낸다", async () => {
  const collected: { url: string; init: RequestInit }[] = [];
  const http: Http = async (url, init) => {
    collected.push({ url, init });
    return init.method === "POST" ? sse([events, completed]) : Response.json(samples.chatgpt);
  };
  const id = (await listModels(http, fake))[0]!.id;
  assert.equal(await infer(http, fake, id, { text: "test", png }), answer);
  assert.deepEqual(
    collected.map((r) => r.url),
    ["https://api.openai.com/v1/models", "https://api.openai.com/v1/responses"]
  );
  for (const { init } of collected) {
    assert.equal(init.redirect, "error");
    assert(!String(init.body).includes(fake));
    const headers = new Headers(init.headers);
    assert.equal(headers.get("authorization"), "Bearer " + fake);
    assert(!headers.has("x-api-key") && !headers.has("x-goog-api-key"));
  }
  const data = JSON.parse(String(collected[1]!.init.body));
  assert.equal(data.stream, true);
  assert.equal(data.store, false);
  assert.equal(data.input[0].content[1].type, "input_image");
  assert(!data.tools);
});
test("SSE의 한글 바이트·줄 경계, 종료 누락, 실패와 사용 한도, 중복 종료 처리", async () => {
  assert.equal(await readResponses(sse([events, completed], true)), answer);
  for (const invalid of [
    [events],
    [events, "[DONE]"],
    [events, completed, completed],
    [events, '{"type":"response.failed"}'],
    ["unparseable"],
    [completed],
  ])
    await assert.rejects(readResponses(sse(invalid)), DeskError);
  await assert.rejects(
    readResponses(
      sse([
        JSON.stringify({
          type: "response.failed",
          response: { error: { code: "subscription_sharing_usage_limit_exceeded" } },
        }),
      ])
    ),
    (e) => e instanceof DeskError && e.action === "usage"
  );
});
test("한도와 인증 실패, 서비스 오류에서 키·서버 원문을 노출하지 않고 재전송하지 않는다", async () => {
  for (const status of [400, 401, 402, 403, 404, 422, 429, 500, 503]) {
    let calls = 0;
    const http: Http = async () => {
      calls++;
      return Response.json({ reason: fake }, { status });
    };
    await assert.rejects(
      infer(http, fake, "mock-model", { text: "간판 수정" }),
      (e) => e instanceof DeskError && !e.message.includes(fake) && (status !== 429 || e.action === "usage")
    );
    assert.equal(calls, 1);
  }
  await assert.rejects(
    infer(
      async () => {
        throw Error(fake);
      },
      fake,
      "mock-model",
      { text: "요청" }
    ),
    (e) => e instanceof DeskError && !e.message.includes(fake)
  );
});
test("이미지는 선택한 시안에만 첨부되고 명시적으로 일회용 전송을 확인해야 추론 요청이 발생한다", async (t) => {
  const { assistant, requests } = fixture(t);
  assert.equal(requests.length, 0);
  const connected = assistant.state();
  assert(!JSON.stringify(connected).includes(fake));
  assert.equal(requests.length, 0);
  const models = await assistant.list();
  assert.equal(models.service, "chatgpt");
  assert.equal(requests.length, 1);
  const ticket = await assistant.prepare(question);
  assert(!ticket.text.includes(form.businessName));
  assert(!ticket.text.includes(form.phone));
  assert(!ticket.image);
  assert.equal(requests.length, 1);
  const result = await assistant.submit(ticket.id);
  assert.deepEqual(result, interpret(question, answer));
  assert.equal(requests.length, 2);
  assert(!String(requests.at(-1)?.init.body).includes("base64"));
  await assert.rejects(assistant.submit(ticket.id));
  assert.equal(requests.length, 2);
  const image = { id: "sample", version: "v002" };
  await assert.rejects(assistant.prepare({ ...question, form: { ...form, phone: "" }, image }), /달라/);
  const attached = await assistant.prepare({ ...question, image });
  assert.equal(attached.image, "data:image/png;base64," + png.toString("base64"));
  await assistant.submit(attached.id);
  assert(String(requests.at(-1)?.init.body).includes(png.toString("base64")));
  const revoke = await assistant.prepare(question);
  assistant.cancel();
  await assert.rejects(assistant.submit(revoke.id));
  assert.equal(requests.length, 3);
});
test("구독 변경은 이전 전송 확인을 무효화하고 키가 들어간 문장을 보내지 않는다", async (t) => {
  const { assistant, vault, requests } = fixture(t);
  await assistant.list();
  const old = await assistant.prepare(question);
  await assistant.selectApp("gemini", "copy");
  await assistant.list();
  await assert.rejects(assistant.submit(old.id));
  await assert.rejects(assistant.prepare(question));
  await assert.rejects(
    assistant.prepare({
      ...question,
      service: "gemini",
      model: "copy",
      prompt: "잘못 붙인 sk-" + "x".repeat(40),
    }),
    /비밀 키/
  );
  assert(requests.every((r) => r.init.method !== "POST"));
  await assistant.select("chatgpt", vault.read().current);
  assert.equal(assistant.state().selected, "chatgpt");
  assert.deepEqual(vault.read().keys, {});
});
test("AI 응답은 허용된 수정만 제안하고 원래 의뢰 내용과 문구를 보존한다", () => {
  const safe = interpret(question, answer);
  assert.deepEqual(safe.changed, ["logoPercent", "tracking"]);
  assert.equal(safe.next.businessName, form.businessName);
  assert.equal(safe.next.phone, form.phone);
  assert.equal(form.logoPercent, 100);
  assert(!message(question).text.includes(form.phone));
  for (const changes of [
    { jsx: "evil()" },
    { businessName: "없는치과" },
    { phone: "02-9999-1111" },
    { phone: "" },
    { productionWidthMm: 9000 },
    { logoPercent: 5 },
    { tracking: 120 },
    { category: "random" },
    { primary: "#FFFFFF" },
    { workingScale: 1 },
    { font: "Bad" },
  ])
    assert.throws(() => interpret(question, JSON.stringify({ summary: "제안", changes })));
  const q = { ...question, prompt: "가로 4.5미터, 세로 100센티. 상호는 미소치과, 전화번호는 빼 줘." };
  const next = interpret(
    q,
    JSON.stringify({
      summary: "반영",
      changes: { businessName: "미소치과", phone: "", productionWidthMm: 4500, productionHeightMm: 1000 },
    })
  ).next;
  assert.equal(asBrief(next).productionWidthMm, 4500);
  assert(!asBrief(next).phone);
  assert.throws(() => interpret(question, "alert()"));
  assert.throws(() => interpret(question, '{"summary":"제안","changes":{"__proto__":{"k":true}}}'));
});
test("Claude와 Gemini 직접 전달에서 잘린 제안은 거부하고 올바른 답변은 한 번만 적용한다", async (t) => {
  const { assistant, requests } = fixture(t);
  for (const service of ["claude", "gemini"] as const) {
    await assistant.selectApp(service, "copy");
    await assistant.list();
    const ticket = await assistant.prepare({ ...question, service, model: "copy" });
    await assistant.begin(ticket.id);
    await assert.rejects(assistant.submit(ticket.id, undefined, answer.slice(0, -1)));
    assert.deepEqual(await assistant.submit(ticket.id, undefined, answer), interpret(question, answer));
    await assert.rejects(assistant.submit(ticket.id, undefined, answer));
  }
  assert.deepEqual(requests, []);
});

test("앱은 등록 이외의 경로와 키 헤더 및 예전 개발자 키를 전송 전에 거부한다", async (t) => {
  let sent = 0;
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    sent++;
    assert.equal(init.redirect, "error");
    assert.equal(init.credentials, "omit");
    return Response.json({});
  });
  for (const url of [
    "https://api.openai.com/v1/responses?x=1",
    "https://api.anthropic.com/v1/messages",
    "https://generativelanguage.googleapis.com/v1beta/models",
    "http://api.openai.com/v1/responses",
    "https://other.invalid",
  ]) {
    await assert.rejects(direct(url, { method: "POST" }), DeskError);
  }
  const url = "https://api.openai.com/v1/responses";
  for (const headers of [
    {},
    { authorization: "Bearer sk-ignored-dev" },
    { authorization: "Bearer mock-log-in", "x-api-key": fake },
    { "x-goog-api-key": fake },
  ] as Record<string, string>[]) {
    await assert.rejects(direct(url, { method: "POST", headers }), DeskError);
  }
  assert.equal(sent, 0);
  await direct(url, { method: "POST", headers: { Authorization: "Bearer mock-log-in" } });
  assert.equal(sent, 1);
});
test("플랜 제한과 일시 장애를 구분하고 서버 응답과 민감한 세부 정보를 화면에 노출하지 않는다", async () => {
  for (const [code, status, pattern] of [
    ["subscription_sharing_user_not_eligible", 403, /워크스페이스/],
    ["subscription_sharing_usage_unavailable", 503, /사용량/],
    ["subscription_sharing_usage_limit_exceeded", 429, /이 앱의 한도/],
    ["subscription_sharing_route_not_supported", 403, /버전/],
    ["subscription_sharing_unsupported_capability", 400, /모델/],
    ["subscription_sharing_invalid_user", 401, /로그인/],
  ] as const) {
    const http: Http = async () =>
      Response.json(
        { error: { code, param: "input[0]", message: fake } },
        { status, headers: { "x-request-id": "req_demo" } }
      );
    await assert.rejects(infer(http, fake, "mock", { text: "x" }), (e) => {
      assert(e instanceof DeskError);
      assert.match(e.message, pattern);
      assert(!e.message.includes(fake));
      assert.deepEqual(e.diagnostic, { code, status, shape: "error", param: "input[0]", requestId: "req_demo" });
      return true;
    });
  }
  await assert.rejects(
    infer(async () => Response.json({ detail: fake }, { status: 403 }), fake, "mock", { text: "x" }),
    (e) => e instanceof DeskError && e.diagnostic?.shape === "detail" && !JSON.stringify(e).includes(fake)
  );
});
