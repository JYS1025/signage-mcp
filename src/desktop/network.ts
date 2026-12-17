import { z } from "zod";
import { DeskError, unreadable } from "../errors.js";
export { DeskError, unreadable };

export type Http = (url: string, init: RequestInit) => Promise<Response>;
// The desktop transport is reachable only from the local OAuth client and
// the models/Responses routes. Developer API keys are never accepted.
const allowed = new Set([
  "GET https://auth.openai.com/.well-known/openid-configuration",
  "GET https://auth.openai.com/.well-known/jwks.json",
  "POST https://auth.openai.com/api/accounts/oauth/token",
  "POST https://auth.openai.com/api/accounts/oauth/revoke",
  "GET https://api.openai.com/v1/models",
  "POST https://api.openai.com/v1/responses",
]);
export const direct: Http = async (url, init) => {
  if (!allowed.has((init.method ?? "GET") + " " + url)) throw new DeskError("등록되지 않은 AI 연결입니다.");
  const headers = new Headers(init.headers);
  if (
    headers.has("x-api-key") ||
    headers.has("x-goog-api-key") ||
    (url.startsWith("https://api.openai.com/") &&
      !/^Bearer (?!sk-)[!-~]+$/.test(headers.get("authorization") ?? ""))
  )
    throw new DeskError("인증된 ChatGPT 플랜으로만 요청할 수 있습니다.");
  return fetch(url, { ...init, redirect: "error", credentials: "omit" });
};
export function stopped() {
  return new DeskError("요청을 취소했어요. 이미 전송한 요청은 이용량에 포함될 수 있어요.");
}

export async function request(http: Http, url: string, init: RequestInit, signal?: AbortSignal, ms = 15000) {
  try {
    const timeout = AbortSignal.timeout(ms);
    return await http(url, {
      ...init,
      redirect: "error",
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch {
    if (signal?.aborted) throw stopped();
    throw new DeskError("연결에 실패했어요. 인터넷 연결과 서비스 상태를 확인해 주세요.");
  }
}

export async function* chunks(response: Response, limit = 2 * 1024 * 1024) {
  const stream = response.body?.getReader();
  if (!stream) throw unreadable();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  try {
    for (;;) {
      const { value, done } = await stream.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) throw unreadable();
      yield decoder.decode(value, { stream: true });
    }
    yield decoder.decode();
  } catch {
    throw unreadable();
  } finally {
    await stream.cancel().catch(() => {});
    stream.releaseLock();
  }
}

export async function readJson(response: Response, limit?: number): Promise<unknown> {
  let raw = "";
  for await (const chunk of chunks(response, limit)) raw += chunk;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw unreadable();
  }
}

export function checked<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw unreadable();
  return parsed.data;
}

const identifier = (value: unknown) =>
  typeof value === "string" && /^[\w.:[\]-]{1,128}$/.test(value) ? value : undefined;

export function planFailure(
  response: Response,
  shape: "error" | "detail" | "other" | "stream",
  rawCode?: unknown,
  rawParam?: unknown
) {
  const status = response.status;
  const code = identifier(rawCode);
  const diagnostic = {
    status,
    shape,
    code,
    param: identifier(rawParam),
    requestId: identifier(response.headers.get("x-request-id")),
  };
  const error = (msg: string, action?: "usage" | "connect") => new DeskError(msg, action, diagnostic);
  switch (code) {
    case "subscription_sharing_usage_limit_exceeded":
      return error(
        "ChatGPT 사용 한도에 도달했어요. 사용량 관리에서 플랜과 이 앱의 한도를 확인해 주세요.",
        "usage"
      );
    case "subscription_sharing_user_not_eligible":
      return error(
        "이 계정 또는 워크스페이스에서 간판공방의 ChatGPT 플랜 사용이 허용되지 않습니다. 다른 계정을 선택하거나 로컬 작업을 계속하세요.",
        "connect"
      );
    case "subscription_sharing_usage_unavailable":
      return error("지금은 ChatGPT 사용량을 확인할 수 없어요. 로그인은 유지됩니다. 나중에 다시 확인해 주세요.");
    case "subscription_sharing_unsupported_capability":
      return error("이 요청은 ChatGPT 플랜에서 지원되지 않아요. 다른 모델을 선택하거나 첨부 이미지를 빼 보세요.");
    case "subscription_sharing_route_not_supported":
      return error("이 버전의 앱에서는 ChatGPT 플랜에 연결할 수 없습니다. 앱 버전과 플랜 지원 여부를 확인하세요.");
    case "subscription_sharing_invalid_user":
      return error("ChatGPT 계정을 확인할 수 없어요. AI 연결에서 다시 로그인해 주세요.", "connect");
  }
  if (status === 401)
    return error("ChatGPT 인증과 플랜 사용 권한을 확인할 수 없어요. AI 연결에서 계정을 확인하세요.", "connect");
  if (status === 403)
    return error(
      "이 계정 또는 지역의 정책에 따라 ChatGPT 요청을 처리할 수 없어요. 사용 권한을 확인하세요.",
      "connect"
    );
  if (status === 429 || status === 402)
    return error(
      "지금은 요청할 수 없어요. ChatGPT 사용량과 플랜 한도를 확인하거나 잠시 후 다시 시도하세요.",
      "usage"
    );
  if ([400, 404, 413, 422].includes(status))
    return error("이 모델에서 요청을 처리하지 못했어요. 모델을 바꾸거나 이미지 없이 시도해 주세요.");
  return error("ChatGPT에서 요청을 완료하지 못했어요. 작업은 그대로 두었습니다. 잠시 후 다시 시도해 주세요.");
}
export async function checkStatus(response: Response) {
  if (response.ok) return;
  // Admission may fail before a stream exists. Keep only safe identifiers from the error body.
  const data = await readJson(response, 65536).catch(() => null);
  const parsed = z.object({ error: z.object({ code: z.unknown(), param: z.unknown() }) }).safeParse(data);
  if (parsed.success) throw planFailure(response, "error", parsed.data.error.code, parsed.data.error.param);
  throw planFailure(response, data && typeof data === "object" && "detail" in data ? "detail" : "other");
}
