import { basename } from "node:path";
import { z } from "zod";
import { safeDir } from "../checkpoint.js";
import { BriefSchema } from "../brief.js";
import { runProject } from "../project.js";
import { mode, reply } from "./workspace.js";

async function start() {
  let data = "";
  for await (const chunk of process.stdin) {
    data += chunk;
    if (data.length > 16384) throw Error();
  }
  const command = z
    .object({ root: z.string().min(1), brief: BriefSchema, kind: mode })
    .strict()
    .parse(JSON.parse(data));
  try {
    const result = await runProject(command.brief, command.kind, safeDir(command.root));
    return { ok: true, id: basename(result.dir) };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (command.kind === "illustrator") {
      if (msg.includes("BLOCKED"))
        return { ok: false, error: "실행 중인 Illustrator를 찾지 못했어요. 설치와 실행 상태를 확인해 주세요." };
      if (/already open|An Illustrator document/.test(msg))
        return { ok: false, error: "열린 문서가 있어 멈췄어요. 다른 작업에는 손대지 않았습니다." };
      if (/exact font|Substitution/.test(msg))
        return { ok: false, error: "Illustrator에서 Pretendard ExtraBold 글꼴을 확인해 주세요." };
      return {
        ok: false,
        error:
          "Illustrator 검사를 마치지 못했어요. 자동으로 재시도하지 않습니다. 실행 상태와 새 작업 폴더를 확인해 주세요.",
      };
    }
    return {
      ok: false,
      error: "문구와 배치를 검증하지 못했어요. 색 대비와 글자 크기를 확인하고 다른 배치로 다시 시도해 주세요.",
    };
  }
}
start()
  .then((value) => process.stdout.write(JSON.stringify(reply.parse(value))))
  .catch(() => {
    process.exitCode = 1;
  });
