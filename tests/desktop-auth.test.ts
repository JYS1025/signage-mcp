import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes, createCipheriv, createDecipheriv } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { SignJWT, exportJWK, generateKeyPair } from "jose";
import { ChatLogin } from "../src/desktop/chatgpt.js";
import { type Cipher, permitted, publicConnections, Vault } from "../src/desktop/vault.js";
import { type Http } from "../src/desktop/network.js";

const { privateKey, publicKey } = await generateKeyPair("RS256");
const jwk = await exportJWK(publicKey);
const provider = "https://auth.openai.com";
const config = {
  issuer: provider,
  authorization_endpoint: provider + "/api/accounts/authorize",
  token_endpoint: provider + "/api/accounts/oauth/token",
  revocation_endpoint: provider + "/api/accounts/oauth/revoke",
  jwks_uri: provider + "/.well-known/jwks.json",
};
const issued = "oaiapp_mock-local";
const granted = "email profile openid offline_access resource.invoke chatgpt.tokens.use.direct";
const response = (v: unknown, status = 200) =>
  new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } });
function testStore(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(), "studio-account-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const key = randomBytes(32);
  const cipher: Cipher = {
    enabled: () => true,
    encrypt(s) {
      const iv = randomBytes(12);
      const aes = createCipheriv("aes-256-gcm", key, iv);
      const ciphertext = Buffer.concat([aes.update(s), aes.final()]);
      return Buffer.concat([iv, aes.getAuthTag(), ciphertext]);
    },
    decrypt(s) {
      const aes = createDecipheriv("aes-256-gcm", key, s.subarray(0, 12));
      aes.setAuthTag(s.subarray(12, 28));
      return Buffer.concat([aes.update(s.subarray(28)), aes.final()]).toString();
    },
  };
  const store = () => new Vault(home, cipher);
  return { home, store, cipher, vault: store() };
}

function authFixture(t: TestContext) {
  const setup = testStore(t);
  const { vault } = setup;
  const urls: URL[] = [],
    grants: URLSearchParams[] = [],
    revocations: URLSearchParams[] = [],
    rejected: number[] = [];
  const options = {
    bad: "",
    scope: granted,
    subject: "a",
    issued,
    returnId: true,
    refreshStatus: "",
    revokeStatus: 200,
  };
  const http: Http = async (url, init) => {
    assert.equal(init.redirect, "error");
    if (url === provider + "/.well-known/openid-configuration")
      return response(
        options.bad === "discovery" ? { ...config, jwks_uri: "https://example.invalid/keys" } : config
      );
    if (url === config.jwks_uri) return response({ keys: [{ ...jwk, alg: "RS256", kid: "proof", use: "sig" }] });
    const data = new URLSearchParams(String(init.body));
    if (url === config.revocation_endpoint) {
      revocations.push(data);
      return new Response("", { status: options.revokeStatus });
    }
    assert.equal(url, config.token_endpoint);
    grants.push(data);
    if (data.get("grant_type") === "refresh_token") {
      if (options.refreshStatus) return response({ error: options.refreshStatus }, 400);
      return response({
        access_token: "new-local-credential",
        refresh_token: "new-local-session",
        expires_in: 3600,
        token_type: "Bearer",
      });
    }
    const attempt = urls.at(-1)!.searchParams;
    const nonce = options.bad === "nonce" ? "wrong" : attempt.get("nonce");
    let id = await new SignJWT({ nonce, email: "parent@example.invalid" })
      .setProtectedHeader({ alg: "RS256", kid: "proof" })
      .setIssuedAt()
      .setSubject(options.subject)
      .setAudience(options.bad === "aud" ? "bad" : options.issued)
      .setIssuer(options.bad === "issuer" ? "https://example.invalid" : provider)
      .setExpirationTime(options.bad === "expiry" ? 1 : "10min")
      .sign(privateKey);
    if (options.bad === "signature") id = id.slice(0, -18) + "AAAAAAAAAAAAAAAAAA";
    return response({
      access_token: "demo-not-real-access",
      refresh_token: "demo-not-real-renew",
      token_type: "Bearer",
      id_token: id,
      scope: options.scope,
      expires_in: 3600,
    });
  };
  const browser = async (href: string) => {
    const link = new URL(href);
    urls.push(link);
    const param = link.searchParams;
    const target = new URL(param.get("redirect_uri")!);
    const base = target.origin;
    rejected.push((await fetch(base + "/callback")).status);
    rejected.push((await fetch(target + "?state=bad&error=access_denied")).status);
    target.searchParams.set("state", param.get("state")!);
    if (options.bad === "denied") target.searchParams.set("error", "access_denied");
    else {
      target.searchParams.set("code", "one-time-test");
      if (options.returnId) target.searchParams.set("client_id", options.issued);
      if (options.bad === "duplicate") target.searchParams.append("code", "two");
    }
    await (await fetch(target)).text();
  };
  const auth = new ChatLogin(vault, http, browser);
  return { ...setup, auth, options, urls, grants, revocations, rejected, http, browser };
}
const signal = () => new AbortController().signal;

test("브라우저 연결은 127.0.0.1에서만 콜백을 받고, PKCE 및 서명 확인 후 플랜 사용을 표시한다", async (t) => {
  const { auth, urls, grants, rejected, vault, store, home } = authFixture(t);
  assert.deepEqual(await auth.login(signal()), { usable: true, welcome: true });
  assert.deepEqual(rejected, [404, 400]);
  const start = urls[0]!,
    params = start.searchParams,
    token = grants[0]!;
  assert.equal(start.origin + start.pathname, config.authorization_endpoint);
  assert.equal(params.get("agent_name_hint"), "간판공방");
  assert.equal(params.get("client_id"), "dynamic_agent_client");
  assert.match(params.get("ext_agent_host_id")!, /^urn:uuid:/);
  assert.match(params.get("redirect_uri")!, /^http:\/\/127\.0\.0\.1:\d+\/auth\/callback$/);
  assert.equal(params.get("redirect_uri"), token.get("redirect_uri"));
  assert.equal(params.get("resource"), "https://api.openai.com/v1");
  assert.equal(token.get("resource"), params.get("resource"));
  assert.equal(params.get("code_challenge_method"), "S256");
  assert.equal(
    createHash("sha256").update(token.get("code_verifier")!).digest("base64url"),
    params.get("code_challenge")
  );
  assert.notEqual(params.get("nonce"), params.get("state"));
  assert.equal(token.get("client_id"), issued);
  assert.equal(token.get("code"), "one-time-test");
  assert(!token.has("client_secret"));
  const data = vault.read();
  assert(permitted(data.accounts[0]));
  assert.deepEqual(store().read(), data);
  const bytes = readFileSync(join(home, "accounts.v1"));
  for (const value of ["parent@example.invalid", "demo-not-real-", issued]) assert(!bytes.includes(value));
  if (process.platform !== "win32") assert.equal(statSync(join(home, "accounts.v1")).mode & 0o777, 0o600);
  const display = JSON.stringify(publicConnections(data));
  assert(!display.includes(issued) && !display.includes("demo-not-real-"));
});
test("권한 동의가 빠진 계정은 인증된 상태여도 AI 요청을 보내지 않는다", async (t) => {
  const { auth, options, vault } = authFixture(t);
  options.scope = "openid email profile offline_access";
  assert.deepEqual(await auth.login(signal()), { usable: false, welcome: false });
  const state = publicConnections(vault.read());
  assert(!state.ready.chatgpt && state.accounts[0]?.signedIn);
  await assert.rejects(auth.access(state.current!), /로그인/);
});
test("플랜 사용 허용을 다시 누를 때만 동의를 요청하고 같은 계정에 권한을 연결한다", async (t) => {
  const { auth, options, vault, urls } = authFixture(t);
  options.scope = "openid email profile offline_access";
  await auth.login(signal());
  assert(!urls[0]!.searchParams.has("prompt"));
  const current = vault.read().current!;
  options.scope = granted;
  options.returnId = false;
  assert.deepEqual(await auth.login(signal(), current), { usable: true, welcome: true });
  const params = urls[1]!.searchParams;
  assert.equal(params.get("client_id"), issued);
  assert.equal(params.get("prompt"), "consent");
  assert.equal(params.get("scope")?.split(" ").includes("chatgpt.tokens.use.direct"), true);
  assert.equal(vault.read().accounts.length, 1);
  assert.equal(await auth.access(current), "demo-not-real-access");
  await auth.login(signal(), current);
  assert(!urls[2]!.searchParams.has("prompt"));
});
test("로그아웃은 갱신 토큰을 폐기하고 동일 계정의 재인증에 발급 ID와 호스트를 재사용한다", async (t) => {
  const { auth, options, vault, urls, revocations } = authFixture(t);
  await auth.login(signal());
  const id = vault.read().current!;
  assert.deepEqual(await auth.logout(id), { confirmed: true });
  assert(!vault.read().accounts[0]?.tokens);
  assert.equal(revocations[0]?.get("token_type_hint"), "refresh_token");
  assert.equal(revocations[0]?.get("token"), "demo-not-real-renew");
  options.returnId = false;
  assert.deepEqual(await auth.login(signal(), id), { usable: true, welcome: false });
  const first = urls[0]!.searchParams,
    second = urls[1]!.searchParams;
  assert.equal(second.get("client_id"), issued);
  assert(!second.has("agent_name_hint") && !second.has("id_token_hint"));
  assert.equal(first.get("ext_agent_host_id"), second.get("ext_agent_host_id"));
  for (const field of ["state", "nonce", "code_challenge"]) assert.notEqual(first.get(field), second.get(field));
});
test("동일 세션의 만료 임박 토큰은 한 번만 갱신하고 교체한 값을 저장한다", async (t) => {
  const { auth, vault, grants, store } = authFixture(t);
  await auth.login(signal());
  const data = vault.read();
  data.accounts[0]!.tokens!.expiresAt = 1;
  vault.write(data);
  const values = await Promise.all(Array.from({ length: 6 }, () => auth.access(data.current!)));
  assert(values.every((v) => v === "new-local-credential"));
  assert.equal(grants.length, 2);
  assert.equal(grants[1]!.get("client_id"), issued);
  assert.equal(grants[1]!.get("refresh_token"), "demo-not-real-renew");
  assert(!grants[1]!.has("scope"));
  assert.equal(store().read().accounts[0]?.tokens?.refresh, "new-local-session");
});
test("일시 오류는 자격 증명을 보존하고 무효화된 갱신 토큰은 재사용하지 않는다", async (t) => {
  const { auth, vault, options } = authFixture(t);
  await auth.login(signal());
  const data = vault.read();
  data.accounts[0]!.tokens!.expiresAt = 1;
  vault.write(data);
  options.refreshStatus = "temporarily_unavailable";
  await assert.rejects(auth.access(data.current!));
  assert(vault.read().accounts[0]?.tokens);
  options.refreshStatus = "invalid_grant";
  await assert.rejects(auth.access(data.current!), /로그인/);
  assert.equal(vault.read().accounts[0]?.tokens, undefined);
});
test("폐기 서버 오류는 제한된 재시도 후 로컬 로그아웃하며 원격 미확인을 알려준다", async (t) => {
  const { auth, vault, options, revocations } = authFixture(t);
  await auth.login(signal());
  options.revokeStatus = 503;
  assert.deepEqual(await auth.logout(vault.read().current!), { confirmed: false });
  assert.equal(revocations.length, 2);
  assert(!vault.read().accounts[0]?.tokens);
});
test("변조된 토큰, 잘못된 서명자·대상·시각·nonce·키 서버, 거절 및 잘못된 콜백 차단", async (t) => {
  const { auth, options, vault, grants } = authFixture(t);
  for (const bad of [
    "signature",
    "nonce",
    "expiry",
    "issuer",
    "aud",
    "discovery",
    "denied",
    "duplicate",
    "missing",
    "dynamic",
  ]) {
    options.bad = bad;
    options.returnId = bad !== "missing";
    if (bad === "dynamic") options.issued = "dynamic_agent_client";
    await assert.rejects(auth.login(signal()), Error, bad);
    assert.equal(vault.read().accounts.length, 0, bad);
  }
  assert.equal(grants.length, 6);
});
test("재인증 중 계정이 바뀌면 기존 계정을 보존하고 다른 계정 추가는 분리한다", async (t) => {
  const { auth, options, vault } = authFixture(t);
  await auth.login(signal());
  const first = vault.read();
  options.subject = "b";
  await assert.rejects(auth.login(signal(), first.current));
  assert.deepEqual(vault.read(), first);
  options.issued = "oaiapp_second";
  await assert.rejects(auth.login(signal(), first.current));
  await auth.login(signal());
  const all = vault.read();
  assert.equal(all.accounts.length, 2);
  assert.notEqual(all.current, first.current);
  await assert.rejects(auth.access(first.current!));
});
test("사용자가 취소하면 대기 포트를 닫고 암호화할 수 없거나 손상된 저장소는 덮어쓰지 않는다", async (t) => {
  const { vault, http, cipher, home, store } = authFixture(t);
  const stop = new AbortController();
  let callback = "";
  const auth = new ChatLogin(vault, http, async (href) => {
    callback = new URL(href).searchParams.get("redirect_uri")!;
    stop.abort();
  });
  await assert.rejects(auth.login(stop.signal), /취소/);
  await assert.rejects(fetch(callback));
  const path = join(home, "accounts.v1");
  writeFileSync(path, Buffer.from("invalid-sealed-file"));
  assert.throws(() => store().read(), /보존/);
  assert.equal(readFileSync(path, "utf8"), "invalid-sealed-file");
  cipher.enabled = () => false;
  assert.throws(() => vault.write(vault.read()), /보안 저장소/);
});
