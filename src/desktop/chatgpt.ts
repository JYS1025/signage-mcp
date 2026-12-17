import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import { createLocalJWKSet, jwtVerify, type JSONWebKeySet } from "jose";
import { z } from "zod";
import { DeskError, type Http, checked, request, readJson } from "./network.js";
import { type Account, permitted, type Session, Vault } from "./vault.js";

// Independent implementation of the published loopback flow for locally hosted clients.
const issuer = "https://auth.openai.com";
const resource = "https://api.openai.com/v1";
const authorize = issuer + "/api/accounts/authorize";
const tokenUrl = issuer + "/api/accounts/oauth/token";
const dynamic = "dynamic_agent_client";
const wanted = "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct";
const random = () => randomBytes(32).toString("base64url");
const reauth = () => new DeskError("ChatGPT에 다시 로그인해 주세요. 다른 서비스로 전환하지 않았어요.", "connect");
const cancelled = () => new DeskError("ChatGPT 로그인을 취소했어요.");
const registrationError = () =>
  new DeskError("ChatGPT 로그인을 안전하게 확인할 수 없어요. 계정과 앱 사용 권한을 확인해 주세요.");
const discovery = z.object({
  issuer: z.literal(issuer),
  authorization_endpoint: z.literal(authorize),
  token_endpoint: z.literal(tokenUrl),
  jwks_uri: z.literal(issuer + "/.well-known/jwks.json"),
  revocation_endpoint: z.literal(issuer + "/api/accounts/oauth/revoke"),
});
const returned = z.object({
  access_token: z.string().regex(/^[!-~]{1,32768}$/),
  refresh_token: z.string().min(1).max(32768),
  token_type: z.string().regex(/^bearer$/i),
  expires_in: z.number().int().positive().max(86400),
  id_token: z.string().min(1).max(32768).optional(),
  scope: z.string().min(1).max(4096).optional(),
});
const identity = z.object({ sub: z.string().min(1).max(512), email: z.string().email().max(320).optional() });
const terminal = new Set([
  "invalid_grant",
  "invalid_refresh_token",
  "token_expired",
  "refresh_token_expired",
  "refresh_token_invalidated",
  "refresh_token_reused",
]);
const noRedirect = { method: "GET" };
type Browser = (url: string) => Promise<void>;
type Code = { client: string; code: string; redirect: string; nonce: string; verifier: string };
async function receive(open: Browser, host: string, signal: AbortSignal, account?: Account): Promise<Code> {
  if (signal.aborted) throw cancelled();
  const state = random(),
    nonce = random(),
    verifier = random();
  const server = createServer({ requestTimeout: 5000, headersTimeout: 5000, maxHeaderSize: 16384 });
  server.maxConnections = 8;
  const timed = AbortSignal.any([signal, AbortSignal.timeout(180_000)]);
  const abortMessage = () =>
    signal.aborted ? cancelled() : new DeskError("로그인 시간이 지났어요. 다시 시도해 주세요.");
  try {
    await new Promise<void>((resolve, reject) => {
      server.once("error", () => reject(new DeskError("로그인에 필요한 로컬 연결을 열 수 없어요.")));
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const address = server.address();
    if (!address || typeof address === "string") throw registrationError();
    const authority = "127.0.0.1:" + address.port;
    const redirect = "http://" + authority + "/auth/callback";
    const url = new URL(authorize);
    url.search = new URLSearchParams({
      client_id: account?.client ?? dynamic,
      ext_agent_host_id: host,
      ...(account
        ? account.tokens
          ? { id_token_hint: account.tokens.idToken, ...(!permitted(account) ? { prompt: "consent" } : {}) }
          : {}
        : { agent_name_hint: "간판공방" }),
      scope: wanted,
      resource,
      response_type: "code",
      redirect_uri: redirect,
      state,
      nonce,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
    }).toString();
    return await new Promise<Code>((resolve, reject) => {
      let settled = false;
      const abort = () => {
        settled = true;
        reject(abortMessage());
      };
      if (timed.aborted) return abort();
      timed.addEventListener("abort", abort, { once: true });
      server.once("close", () => timed.removeEventListener("abort", abort));
      server.on("request", (req, res) => {
        const send = (status: number, message: string) => {
          res.writeHead(status, {
            "content-type": "text/plain; charset=utf-8",
            "cache-control": "no-store",
            "content-security-policy": "default-src 'none'",
            "referrer-policy": "no-referrer",
            connection: "close",
          });
          res.end(message);
        };
        if (
          settled ||
          req.method !== "GET" ||
          req.headers.host !== authority ||
          !req.url?.startsWith("/auth/callback?")
        )
          return send(404, "요청을 확인할 수 없습니다.");
        const params = new URLSearchParams(req.url.slice(req.url.indexOf("?") + 1));
        if (params.getAll("state").length !== 1 || params.get("state") !== state)
          return send(400, "로그인 요청이 일치하지 않습니다.");
        settled = true;
        if (params.has("error")) {
          send(400, "로그인이 완료되지 않았습니다. 간판공방에서 다시 시도해 주세요.");
          return reject(
            params.get("error") === "access_denied"
              ? new DeskError("ChatGPT 사용에 동의하지 않아 연결하지 않았어요.")
              : registrationError()
          );
        }
        const client = params.get("client_id") ?? account?.client;
        const code = params.get("code");
        if (
          !client ||
          client === dynamic ||
          !/^[\w.-]{1,256}$/.test(client) ||
          params.getAll("client_id").length > 1 ||
          (account && client !== account.client) ||
          !code ||
          code.length > 8192 ||
          params.getAll("code").length !== 1
        ) {
          send(400, "로그인 정보를 확인하지 못했습니다. 간판공방으로 돌아가 주세요.");
          return reject(registrationError());
        }
        res.once("finish", () => resolve({ client, code, redirect, nonce, verifier }));
        send(200, "간판공방이 로그인 요청을 받았습니다. 이 창을 닫고 앱에서 연결 결과를 확인해 주세요.");
      });
      open(url.href).catch(() => reject(new DeskError("기본 브라우저에서 로그인을 열 수 없어요.")));
    });
  } finally {
    server.close();
    server.closeAllConnections();
  }
}

const form = (data: Record<string, string>) => ({
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams(data).toString(),
});
class Expired extends Error {}
export class ChatLogin {
  private renewing = new Map<string, Promise<string>>();
  constructor(
    private vault: Vault,
    private http: Http,
    private open: Browser
  ) {}
  private async discovery(signal?: AbortSignal) {
    const r = await request(this.http, issuer + "/.well-known/openid-configuration", noRedirect, signal, 7000);
    if (!r.ok) throw registrationError();
    return checked(discovery, await readJson(r, 65536));
  }
  private async verify(token: string, client: string, nonce?: string, signal?: AbortSignal) {
    const metadata = await this.discovery(signal);
    const response = await request(this.http, metadata.jwks_uri, noRedirect, signal);
    if (!response.ok) throw registrationError();
    const keys = (await readJson(response, 262144)) as JSONWebKeySet;
    try {
      const { payload } = await jwtVerify(token, createLocalJWKSet(keys), {
        issuer,
        audience: client,
        algorithms: ["RS256"],
        requiredClaims: ["exp", "sub", "iat"],
        clockTolerance: 10,
      });
      if (
        (nonce && payload.nonce !== nonce) ||
        (payload.azp !== undefined && payload.azp !== client) ||
        (Array.isArray(payload.aud) && payload.aud.length > 1 && payload.azp !== client) ||
        typeof payload.iat !== "number" ||
        payload.iat > Date.now() / 1000 + 60
      )
        throw registrationError();
      return identity.parse(payload);
    } catch {
      throw registrationError();
    }
  }
  private async exchange(args: Record<string, string>, previous?: Session, signal?: AbortSignal) {
    const r = await request(this.http, tokenUrl, form({ ...args, resource }), signal);
    const payload = await readJson(r, 128 * 1024);
    if (!r.ok) {
      const error = z.object({ error: z.string() }).safeParse(payload);
      if (previous && error.success && terminal.has(error.data.error)) throw new Expired();
      throw new DeskError(
        "ChatGPT 인증에 실패했어요. 계정과 연결 권한을 확인한 뒤 다시 시도해 주세요.",
        "connect"
      );
    }
    const body = checked(returned, payload);
    const scope = body.scope?.split(/\s+/) ?? previous?.scopes;
    const token = body.id_token ?? previous?.idToken;
    if (!scope || !token) throw registrationError();
    const session: Session = {
      access: body.access_token,
      refresh: body.refresh_token,
      idToken: token,
      scopes: scope,
      expiresAt: Date.now() + body.expires_in * 1000,
    };
    return { session, newId: body.id_token };
  }
  async login(signal: AbortSignal, id?: string) {
    const before = this.vault.read();
    const account = id ? before.accounts.find((a) => a.id === id) : undefined;
    if (id && !account) throw registrationError();
    this.vault.write(before); // Host ID and encrypted storage must exist before the browser opens.
    const auth = await receive(this.open, before.host, signal, account);
    const { session } = await this.exchange(
      {
        grant_type: "authorization_code",
        client_id: auth.client,
        code: auth.code,
        redirect_uri: auth.redirect,
        code_verifier: auth.verifier,
      },
      undefined,
      signal
    );
    const claims = await this.verify(session.idToken, auth.client, auth.nonce, signal);
    if (signal.aborted) throw cancelled();
    const data = this.vault.read();
    const match = data.accounts.find((a) => a.client === auth.client);
    if ((match && match.subject !== claims.sub) || (account && match?.id !== account.id))
      throw registrationError();
    const record: Account = match ?? {
      id: randomUUID(),
      client: auth.client,
      subject: claims.sub,
      welcomed: false,
    };
    if (!match) data.accounts.push(record);
    record.email = claims.email ?? record.email;
    record.tokens = session;
    const welcome = permitted(record) && !record.welcomed;
    if (welcome) record.welcomed = true;
    data.current = record.id;
    data.selected = "chatgpt";
    delete data.official;
    this.vault.write(data);
    return { welcome, usable: permitted(record) };
  }
  async access(id: string) {
    const data = this.vault.read();
    const a = data.accounts.find((a) => a.id === id);
    if (!a?.tokens || !permitted(a) || data.current !== id) throw reauth();
    if (a.tokens.expiresAt > Date.now() + 60000) return a.tokens.access;
    const existing = this.renewing.get(id);
    if (existing) return existing;
    const next = this.refresh(a, a.tokens).finally(() => this.renewing.delete(id));
    this.renewing.set(id, next);
    return next;
  }
  private async refresh(a: Account, previous: Session) {
    try {
      const { session, newId } = await this.exchange(
        { grant_type: "refresh_token", client_id: a.client, refresh_token: previous.refresh },
        previous
      );
      if (newId && (await this.verify(newId, a.client)).sub !== a.subject) throw new Expired();
      const current = this.vault.read();
      const target = current.accounts.find((x) => x.id === a.id);
      if (!target || target.tokens?.refresh !== previous.refresh) throw reauth();
      target.tokens = session;
      this.vault.write(current);
      if (!permitted(target) || current.current !== a.id) throw reauth();
      return session.access;
    } catch (e) {
      if (!(e instanceof Expired)) throw e;
      const data = this.vault.read();
      const target = data.accounts.find((x) => x.id === a.id);
      if (target?.tokens?.refresh === previous.refresh) {
        delete target.tokens;
        this.vault.write(data);
      }
      throw reauth();
    }
  }
  async logout(id: string) {
    const data = this.vault.read();
    const a = data.accounts.find((x) => x.id === id);
    if (!a?.tokens) throw reauth();
    let confirmed = false;
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        if (attempt) await delay(350);
        try {
          const metadata = await this.discovery();
          const response = await request(
            this.http,
            metadata.revocation_endpoint,
            form({ token: a.tokens.refresh, token_type_hint: "refresh_token", client_id: a.client }),
            undefined,
            7000
          );
          await response.body?.cancel();
          confirmed = response.status === 200;
          if (response.status < 500) break;
        } catch {
          /* A single bounded retry for a network failure. */
        }
      }
    } finally {
      delete a.tokens;
      this.vault.write(data);
    }
    return { confirmed };
  }
}
