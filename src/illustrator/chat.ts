// Only the host handles login and chat. No panel, account relay, user-selected path or network listener.
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { illustratorServer, toolResult } from "./mcp.js";
import { referenceInput, references, studyInput, studyExamples } from "../catalog/chat.js";
import { LocalSkillSession, localInput } from "../catalog/local-study.js";

const base = fileURLToPath(new URL("../../../", import.meta.url));
const portable = process.argv.length === 3 && process.argv[2] === "--references" && basename(base) === "engine";
if (process.argv.length !== 2 && !portable) throw Error("채팅 MCP는 추가 실행 옵션을 사용하지 않습니다.");
const mcp = illustratorServer(
  undefined,
  "signage_references와 signage_study는 합성 연습 전용입니다. 실제 고객 폴더를 읽거나 합성 규칙을 실무에 적용하지 마세요." +
    (portable
      ? " 사용자가 준비한 비식별 PNG는 signage_local_skills만 사용하세요. 승인 번호와 항목은 사용자가 직접 알려 줄 때까지 기다리세요. 파일을 직접 열거나 번호를 추측하지 마세요."
      : ""),
  portable ? JSON.parse(readFileSync(join(base, "package.json"), "utf8")).version : undefined
);
const annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
mcp.registerTool(
  "signage_references",
  {
    description:
      "합성 간판 20건을 업종, 종류, 분위기, 로고, 색과 형태로 검색한다. form을 주면 입력한 시안과 유사한 순으로 정렬한다. 사용자가 그림을 원할 때만 includePreview로 최대 3장을 보낸다.",
    inputSchema: referenceInput,
    annotations,
  },
  (args) => toolResult(() => references(args))
);
mcp.registerTool(
  "signage_study",
  {
    description:
      "연습 예제의 디자인 스킬 후보를 분석한다. 빈 입력은 그룹 탐색, category 지정은 가설과 반례 검사다. 종류·분위기로 범위를 좁힐 수 있다. 독립 사례 5건 미만은 보류한다. 등록·적용하지 않는다.",
    inputSchema: studyInput,
    annotations,
  },
  (args) => toolResult(() => studyExamples(args))
);
if (portable) {
  const session = new LocalSkillSession(join(dirname(base), "References"));
  mcp.registerTool(
    "signage_local_skills",
    {
      description:
        "직접 준비한 비식별 PNG 전용. prepare에는 category와 kind만 넣어 검토표를 만든다. 사용자가 알려 준 검토번호 code와 허용한 그림 번호 approved로 study, 다음 요청에서 저장번호 code와 선택한 keys로 save. 각 단계에서 응답을 마친다. cancel은 현재 검토만 취소한다. 이미지, 파일명, 고객 정보와 분석 수치는 로컬에 둔다.",
      inputSchema: localInput,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    (args) => toolResult(() => session.invoke(args))
  );
}
await mcp.connect(new StdioServerTransport());
