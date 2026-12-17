import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { DesignPlanSchema, type DesignPlan } from "#mcp/schemas/design-plan.js";
import { business, compileChecked } from "./design.js";

const allowed = [
  "illustrator_status",
  "validate_design_plan",
  "execute_design_plan",
  "inspect_document",
  "revise_design",
  "get_design_plan",
  "critique_design",
] as const;
const response = z.object({
  ok: z.literal(true),
  source: z.enum(["mock", "server"]),
  data: z.unknown(),
  warnings: z.array(z.string()),
});
const executed = z.object({
  planId: z.string(),
  version: z.literal(1),
  verification: z.object({
    missing: z.array(z.string()).max(0),
    failed: z.array(z.unknown()).max(0),
    expectedObjects: z.number(),
    foundObjects: z.number(),
  }),
});
const revised = z.object({
  planId: z.string(),
  fromVersion: z.literal(1),
  toVersion: z.literal(2),
  operations: z.object({ updates: z.literal(1), removals: z.literal(0), additions: z.literal(0) }),
  results: z.object({
    updates: z.object({
      failed: z.array(z.unknown()).max(0),
      updated: z.array(z.object({ name: z.literal(business) })).length(1),
    }),
  }),
});
const item = z.object({
  name: z.string(),
  layer: z.string(),
  contents: z.string().optional(),
  fontSize: z.number().optional(),
  font: z.string().optional(),
});

// The raw MCP client never leaves this scope. Only this fixed set of calls can reach the child.
export async function withMock<T>(dir: string, fn: (session: MockSession) => Promise<T>) {
  if (dir.includes(";")) throw Error("MCP 출력 경로에 세미콜론이 포함되어 있습니다.");
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [resolve(".work/mcp/dist/index.js")],
    cwd: dir,
    env: {
      ...(process.versions.electron ? { ELECTRON_RUN_AS_NODE: "1" } : {}),
      ILLUSTRATOR_ADAPTER: "mock",
      ILLUSTRATOR_AUTO_LAUNCH: "false",
      MCP_TRANSPORT: "stdio",
      ILLUSTRATOR_MCP_ENV_FILE: join(dir, "disabled"),
      ALLOWED_PATHS: dir,
      LOG_LEVEL: "error",
      LOG_DIR: join(dir, "logs"),
    },
  });
  const client = new Client({ name: "signage-fixture", version: "0.1.0" });
  try {
    await client.connect(transport);
    const session = new MockSession(client);
    const status = z
      .object({ adapter: z.literal("mock"), autoLaunch: z.literal(false) })
      .parse(await session.call("illustrator_status", { probe: false }, "server"));
    if (status.adapter !== "mock" || client.getServerVersion()?.version !== "1.2.0")
      throw Error("MCP 구성 불일치");
    return await fn(session);
  } finally {
    await client.close();
  }
}

export class MockSession {
  private id?: string;
  constructor(private readonly client: Client) {}
  async call(name: (typeof allowed)[number], args: Record<string, unknown>, source: "mock" | "server") {
    if (!allowed.includes(name)) throw Error("허용되지 않은 MCP 호출");
    const r = await this.client.callTool({ name, arguments: args });
    const data = r.content as Array<{ type: string; text?: string }>;
    const value = data[0]?.text;
    if (r.isError || !value || data[0]?.type !== "text") throw Error(name + " 실패 " + (value ?? ""));
    const out = response.parse(JSON.parse(value));
    if (source !== out.source) throw Error("MCP 응답 출처 불일치");
    const warnings = out.warnings.filter(
      (w) => !w.startsWith("MOCK ADAPTER:") && !(name === "critique_design" && w.startsWith("No preview file"))
    );
    if (warnings.length) throw Error("MCP 경고 " + warnings.join(", "));
    return out.data;
  }
  async stage(plan: DesignPlan, updates?: Record<string, unknown>[]) {
    const compiled = compileChecked(plan);
    const v = z.object({
      valid: z.literal(true),
      errors: z.array(z.unknown()).max(0),
      warnings: z.array(z.unknown()).max(0),
    });
    v.parse(await this.call("validate_design_plan", { plan }, "server"));
    let execution;
    if (updates) {
      if (!this.id) throw Error("MCP 초안 없음");
      execution = revised.parse(
        await this.call("revise_design", { planId: this.id, updates, apply: true, preview: false }, "mock")
      );
      if (execution.planId !== this.id) throw Error("계획 이력 불일치");
    } else {
      execution = executed.parse(await this.call("execute_design_plan", { plan, preview: false }, "mock"));
      if (execution.verification.foundObjects !== compiled.elements.length) throw Error("MCP 객체 누락");
      this.id = execution.planId;
    }
    const stored = z
      .object({ version: z.number(), plan: DesignPlanSchema })
      .parse(await this.call("get_design_plan", { planId: this.id }, "server"));
    if (!isDeepStrictEqual(stored.plan, plan) || stored.version !== (updates ? 2 : 1))
      throw Error("MCP 계획 버전 불일치");
    const state = z
      .object({ items: z.array(item), layers: z.array(z.object({ name: z.string() })) })
      .parse(await this.call("inspect_document", { deep: true }, "mock"));
    if (
      !isDeepStrictEqual(
        state.layers.map((l) => l.name),
        compiled.layers
      ) ||
      state.items.length !== compiled.elements.length
    )
      throw Error("MCP 레이어 또는 객체 수 불일치");
    for (const spec of compiled.elements) {
      const hits = state.items.filter((i) => i.name === spec.name && i.layer === spec.layer);
      if (
        hits.length !== 1 ||
        (spec.type === "text" &&
          (hits[0]?.contents !== spec.content ||
            hits[0]?.fontSize !== spec.fontSize ||
            !Array.isArray(spec.font) ||
            hits[0]?.font !== spec.font[0]))
      )
        throw Error("MCP 문구 또는 객체가 다릅니다.");
    }
    const critique = z
      .object({ visualAssessment: z.object({ status: z.literal("unavailable") }) })
      .parse(await this.call("critique_design", {}, "mock"));
    return {
      source: "mock" as const,
      execution,
      version: stored.version,
      items: state.items,
      artworkFromMcp: false,
      visualAssessment: critique.visualAssessment.status,
      limitations: "Mock은 경로·실제 글리프·자간 변경을 재현하지 않습니다.",
    };
  }
}
