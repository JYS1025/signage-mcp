import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { DeskError } from "../errors.js";
import { IllustratorHost } from "./adapter.js";
import { SignageSession, help, inputs, names, serverId } from "./session.js";

process.chdir(fileURLToPath(new URL("../../../", import.meta.url)));

type Reply = Record<string, unknown> & { chatImages?: Buffer[] };
export async function toolResult(invoke: () => Promise<Reply>) {
  try {
    const { chatImages = [], ...data } = await invoke();
    return {
      content: [
        { type: "text" as const, text: JSON.stringify(data) },
        ...chatImages.map((png) => ({
          type: "image" as const,
          mimeType: "image/png",
          data: png.toString("base64"),
        })),
      ],
    };
  } catch (err) {
    return {
      isError: true,
      content: [
        {
          type: "text" as const,
          text:
            err instanceof DeskError
              ? err.message
              : "요청을 확인하지 못했습니다. Illustrator와 입력을 확인하세요. 자동 재시도하지 마세요.",
        },
      ],
    };
  }
}

export function illustratorServer(panelRoot?: string, guidance = "", version = serverId.version) {
  const shared = join(homedir(), "Signage-Illustrator");
  const service = new SignageSession(new IllustratorHost(panelRoot ?? shared, shared), panelRoot !== undefined);
  const mcp = new McpServer(
    { ...serverId, version },
    {
      instructions: [
        "Illustrator 작업은 이 서버만 사용하세요. 파일·셸·임의 JSX로 대신 조작하지 마세요.",
        "연습은 signage_selection(practice=true)으로 시작합니다. 실제 작업은 signage_status로 확인하고 선택 수정은 signage_selection(practice=false) 후 signage_plan_edit, 새 문서는 signage_plan_new를 씁니다.",
        "같은 세션에서 순서대로 호출하세요. 대상이나 축척이 모호하면 물어보세요. 사용자가 채팅에서 그림을 원할 때만 연습·신규 입력의 includePreview를 켭니다. 로컬 시안과 실기 결과를 구별하세요.",
        "계획을 먼저 보여 주고 사용자가 그 안을 확인한 다음에만 5분 내 signage_apply를 한 번 호출하세요. Illustrator의 승인 창을 안내하세요. 취소 시 signage_clear. 오류·시간 초과 후 자동 재시도 금지.",
        guidance,
      ].join(" "),
    }
  );
  for (const name of names) {
    mcp.registerTool(
      name,
      {
        description: help[name],
        inputSchema: inputs[name],
        annotations: {
          readOnlyHint: name !== "signage_apply",
          destructiveHint: false,
          idempotentHint: name === "signage_status" || name === "signage_clear",
          openWorldHint: false,
        },
      },
      (args: unknown) => toolResult(() => service.invoke(name, args))
    );
  }
  return mcp;
}
