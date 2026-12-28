import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { DeskError } from "../errors.js";
import { IllustratorHost } from "./adapter.js";
import { SignageSession, help, inputs, learningInputs, names, serverId } from "./session.js";
import type { MemorySession } from "../learning/memory.js";
import { memoryInput } from "../learning/protocol.js";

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

export function chatHost(panelRoot?: string) {
  const shared = join(homedir(), "Signage-Illustrator");
  return new IllustratorHost(panelRoot ?? shared, shared);
}
export function illustratorServer(
  panelRoot?: string,
  guidance = "",
  version = serverId.version,
  memory?: MemorySession,
  host = chatHost(panelRoot)
) {
  const service = new SignageSession(host, panelRoot !== undefined, undefined, memory);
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
        description:
          help[name] +
          (memory && name === "signage_plan_new"
            ? " 추천표의 제안번호를 사용자가 알려 주면 이전과 동일한 form 및 memoryCode로 새 변경안을 만든다."
            : memory && name === "signage_plan_edit"
              ? " 추천표를 승인한 경우 같은 selection과 memoryCode만 사용하고 prompt와 edits는 생략한다."
              : ""),
        inputSchema: (memory ? learningInputs : inputs)[name],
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
  if (memory)
    mcp.registerTool(
      "signage_memory",
      {
        description:
          "사용자가 직접 요청한 경우만 사용. suggest는 현재 시안이나 선택에 kind와 같은 대상 정보로 비교표 작성. draft에만 사용자가 알려 준 검토 폴더 이름 전체를 guide로 지정한다. 수정 기록이 없어도 스킬 비교는 가능하다. review는 같은 상호의 최근 두 v002 시안(draft) 또는 확인된 Illustrator 사본(illustrator)의 수정 판단과 이유를 기록표로 만든다. kind와 decision, reason 필수. 사본은 category, title(상호 선택 글자), target(대상 글자), role도 필요. remember는 사용자가 표에서 읽은 code로만 기록. history는 이력표, withdraw는 철회번호 code와 행 row, cancel은 학습 검토 취소. 단계마다 멈춘다. 번호와 로컬 파일을 직접 읽지 않는다.",
        inputSchema: memoryInput,
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      },
      (args) => toolResult(() => service.learn(args))
    );
  return mcp;
}
