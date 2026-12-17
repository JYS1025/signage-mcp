import { z } from "zod";
import {
  DeskError,
  checkStatus,
  checked,
  chunks,
  type Http,
  readJson,
  request,
  planFailure,
  unreadable,
  stopped,
} from "./network.js";
import { model, modelId } from "./vault.js";

// Sign in with ChatGPT plan usage. The packaged client has no key-based provider.
export type Model = z.infer<typeof model>;
export type Content = { text: string; png?: Buffer };
const resource = "https://api.openai.com/v1";
const catalog = z.object({
  models: z.array(
    z.object({ slug: z.string(), display_name: z.string().nullish(), visibility: z.string().optional() })
  ),
});
export function parseModels(body: unknown): Model[] {
  const rows = checked(catalog, body)
    .models.filter((x) => x.visibility === "list")
    .map((x) => ({ id: x.slug, name: x.display_name || x.slug }));
  const seen = new Set<string>();
  const valid = rows.filter((item) => {
    if (!model.safeParse(item).success || seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
  if (!valid.length) throw new DeskError("사용할 수 있는 모델이 없어요. 계정 권한을 확인해 주세요.", "connect");
  return valid.slice(0, 120);
}

export function choose(models: Model[], saved?: string): Model {
  const pick = models.find((m) => m.id === saved) ?? models[0];
  if (!pick) throw unreadable();
  return pick;
}
export async function listModels(http: Http, token: string, signal?: AbortSignal) {
  const r = await request(http, resource + "/models", { headers: { Authorization: "Bearer " + token } }, signal);
  await checkStatus(r);
  return parseModels(await readJson(r));
}
const event = z.object({
  type: z.string(),
  delta: z.string().optional(),
  code: z.string().nullish(),
  param: z.string().nullish(),
  response: z
    .object({
      error: z.object({ code: z.string().nullish(), param: z.string().nullish() }).nullish(),
      status: z.string().optional(),
    })
    .nullish(),
});
export async function readResponses(response: Response) {
  let pending = "",
    output = "",
    done = false;
  function accept(block: string) {
    const data = block
      .split(/\r?\n/)
      .filter((x) => x.startsWith("data:"))
      .map((x) => x.slice(5).trimStart())
      .join("\n");
    if (!data || data === "[DONE]") return;
    let raw: unknown;
    try {
      raw = JSON.parse(data);
    } catch {
      throw unreadable();
    }
    if (!raw || typeof raw !== "object" || !("type" in raw)) throw unreadable();
    // Some unrelated event types carry objects or audio in delta.
    if (
      ![
        "response.output_text.delta",
        "response.completed",
        "response.failed",
        "response.incomplete",
        "error",
        "response.refusal.delta",
      ].includes(String(raw.type))
    )
      return;
    const e = checked(event, raw);
    if (done) throw unreadable();
    if (e.type === "response.output_text.delta") {
      if (typeof e.delta !== "string") throw unreadable();
      output += e.delta;
      if (output.length > 16000) throw unreadable();
    } else if (e.type === "response.completed" && (!e.response?.status || e.response.status === "completed"))
      done = true;
    else {
      if (e.type === "error" || e.type === "response.failed")
        throw planFailure(
          response,
          "stream",
          e.code ?? e.response?.error?.code,
          e.param ?? e.response?.error?.param
        );
      throw unreadable();
    }
  }
  for await (const part of chunks(response)) {
    pending += part;
    const blocks = pending.split(/\r?\n\r?\n/);
    pending = blocks.pop()!;
    for (const block of blocks) accept(block);
  }
  if (pending.trim()) accept(pending);
  if (!done || !output.trim()) throw unreadable();
  return output;
}

export async function infer(http: Http, token: string, id: string, content: Content, signal?: AbortSignal) {
  if (
    !modelId.safeParse(id).success ||
    !content.text.trim() ||
    content.text.length > 7000 ||
    (content.png?.length ?? 0) > 1024 * 1024
  )
    throw unreadable();
  const data = content.png?.toString("base64");
  const text = content.text;
  const body = {
    model: id,
    stream: true,
    store: false,
    input: [
      {
        role: "user",
        content: [
          { type: "input_text", text },
          ...(data ? [{ type: "input_image", image_url: "data:image/png;base64," + data }] : []),
        ],
      },
    ],
  };

  try {
    const r = await request(
      http,
      resource + "/responses",
      {
        method: "POST",
        headers: { Authorization: "Bearer " + token, "content-type": "application/json" },
        body: JSON.stringify(body),
      },
      signal,
      90000
    );
    await checkStatus(r);
    return await readResponses(r);
  } catch (e) {
    if (signal?.aborted) throw stopped();
    throw e;
  }
}
