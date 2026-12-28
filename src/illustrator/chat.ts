// Only the host handles login and chat. No panel, account relay, user-selected path or network listener.
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { fileURLToPath, pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { z } from "zod";
import { DeskError } from "../errors.js";
import { chatHost, illustratorServer, toolResult } from "./mcp.js";
import { referenceInput, references, studyInput, studyExamples } from "../catalog/chat.js";
import { LocalSkillSession, localInput, learningInput } from "../catalog/local-study.js";
import { MemorySession } from "../learning/memory.js";
import { offlineVision } from "../learning/vision.js";
import { connectedSource } from "../learning/source.js";

const base = fileURLToPath(new URL("../../../", import.meta.url));
const portable =
  process.argv.length === 3 &&
  ["--references", "--learning"].includes(process.argv[2]!) &&
  (basename(base) === "engine" ||
    (process.argv[2] === "--learning" && /^engine-\d+\.\d+\.\d+$/.test(basename(base))));
const source =
  process.argv.length === 3 && process.argv[2] === "--source-learning" ? connectedSource(base) : undefined;
if (process.argv.length !== 2 && !portable && !source)
  throw Error("채팅 MCP는 추가 실행 옵션을 사용하지 않습니다.");
const pkg = portable || source ? JSON.parse(readFileSync(join(base, "package.json"), "utf8")) : undefined;
const version = source ? pkg.learningVersion : pkg?.version;
const learning = !!source || (portable && process.argv[2] === "--learning");
if (learning && (version !== "0.8.0" || (portable && !["engine", "engine-" + version].includes(basename(base)))))
  throw Error("학습판 버전을 확인하세요.");
const root = join(source?.app ?? dirname(base), "References");
const vision = learning ? offlineVision(source?.model ?? join(base, "vision")) : undefined;
const host = chatHost();
const mcp = illustratorServer(
  undefined,
  "signage_references와 signage_study는 합성 연습 전용입니다. 실제 고객 폴더를 읽거나 합성 규칙을 실무에 적용하지 마세요." +
    (portable || source
      ? " 사용자가 준비한 비식별 사본 검토에는 signage_local_skills만 사용하세요. 승인 번호와 항목은 사용자가 직접 알려 줄 때까지 기다리세요. 파일을 직접 열거나 번호를 추측하지 마세요."
      : "") +
    (learning
      ? " 개인 스킬 추출은 signage_local_skills에서 사용자 지정 형식(ai는 PDF 호환 .ai, pdf는 .pdf, png는 PNG, illustrator는 명시적으로 요청한 객체 검토)만 처리하세요. 수정 이력과 스킬 비교는 signage_memory만 사용하세요. 채택·반려 이유와 모든 승인 번호는 사용자가 직접 알려 줍니다. 기록과 제안은 별도이며 제안으로 새 계획을 만든 뒤 실제 적용 승인을 다시 받으세요."
      : ""),
  version,
  vision ? new MemorySession(root, vision) : undefined,
  host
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
      "합성 예제의 규칙 후보를 분석한다. 빈 입력은 그룹 탐색, category 지정은 가설과 반례 검사다. 종류·분위기로 범위를 좁힌다. 5건 미만은 보류한다. comparison에 다른 업종의 일치 수와 미확인 수를 함께 보고한다. 업종 고유의 특성으로 단정하거나 등록·적용하지 않는다.",
    inputSchema: studyInput,
    annotations,
  },
  (args) => toolResult(() => studyExamples(args))
);
if (learning) {
  // Maintenance is opt-in. No network requests on startup, in design tools or while studying private examples.
  const updater = await import(pathToFileURL(join(base, source ? "scripts/update.mjs" : "update.mjs")).href);
  mcp.registerTool(
    "signage_update",
    {
      description:
        "간판 프로그램 유지보수 전용. status는 현재 버전만 로컬에서 확인한다. 새 버전을 확인해 달라는 요청은 check, 사용자가 직접 업데이트를 요청한 경우에만 install을 쓴다. 공식 GitHub 배포본만 검사한다. 개인 자료와 Illustrator를 열지 않는다. restart가 true이면 같은 Chat으로 다시 연결하도록 안내하고 멈춘다.",
      inputSchema: z.object({ action: z.enum(["status", "check", "install"]) }).strict(),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    },
    ({ action }) =>
      toolResult(async () => {
        try {
          return await updater.update(join(dirname(root), "Chat"), action, resolve(base));
        } catch (e) {
          throw new DeskError(updater.publicError(e));
        }
      })
  );
}
if (portable || source) {
  const session = new LocalSkillSession(root, vision, learning ? host.readDrawings : undefined);
  mcp.registerTool(
    "signage_local_skills",
    {
      description:
        (learning
          ? "직접 준비한 비식별 사본 전용. prepare는 category와 kind, 요청한 format만. PNG 기본, .ai는 ai(PDF 호환), PDF는 pdf. 사용자가 Illustrator 객체 검토를 요청한 경우 먼저 signage_status 확인 후 이미 열어 둔 해당 업종 AI 사본만 illustrator로 읽는다. Illustrator 확인창에서 승인한다. 모드를 임의 전환하지 않는다. "
          : "직접 준비한 비식별 PNG 전용. prepare에는 category와 kind만 넣어 검토표를 만든다. ") +
        "사용자가 알려 준 검토번호 code와 허용한 그림 번호 approved로 study, 다음 요청에서 저장번호 code와 선택한 항목으로 save. 각 단계에서 응답을 마친다. cancel은 현재 검토만 취소한다. 이미지, 파일명, 고객 정보와 분석 수치는 로컬에 둔다." +
        (learning
          ? " 시각 후보는 save의 visual로만 선택한다. 장식 밀도 simplicity, 정보 위계 emphasis, 색감 temperature, 색의 수 variety. 측정 항목을 고르지 않았으면 keys는 생략한다."
          : " 선택한 측정 항목만 keys로 보낸다."),
      inputSchema: learning ? learningInput : localInput,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    (args: unknown) => toolResult(() => session.invoke(args))
  );
}
await mcp.connect(new StdioServerTransport());
