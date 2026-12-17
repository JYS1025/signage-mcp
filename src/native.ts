import { readFileSync, lstatSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { z } from "zod";
import { parse } from "acorn";
import { AppleScriptAdapter } from "#mcp/illustrator/bridge/applescript-adapter.js";
import { ComAdapter } from "#mcp/illustrator/bridge/com-adapter.js";
import { parseEnvelope, withTimeout } from "#mcp/illustrator/bridge/bridge.js";
import { OperationQueue } from "#mcp/illustrator/bridge/queue.js";
import { toJsxLiteral } from "#mcp/illustrator/bridge/script-builder.js";
import { detectIllustrator } from "#mcp/illustrator/bridge/detect.js";
import type { DesignPlan } from "#mcp/schemas/design-plan.js";
import { dimensions, type Brief } from "./brief.js";
import { compileChecked, layout, symbolGroup, logoParts } from "./design.js";
import { proofLibrary } from "./library.js";
import { inspectContent, assertSameObjects } from "./quality.js";
import { InspectionSchema, renderLocal, widths, previewFile } from "./render.js";
import { hash, readLocal, safeDir } from "./checkpoint.js";

export { detectIllustrator };
export type Version = "v001" | "v002";
export function nativeJob(brief: Brief, plan: DesignPlan, version: Version) {
  // A native job needs measured objects. Its caller chooses whether to rasterize a proof.
  const local = renderLocal(plan, []).inspection;
  const errors = inspectContent(brief, plan, local);
  if (errors.length) throw Error(errors.join(" / "));
  const { slot, phoneSlot } = layout(brief);
  return {
    version,
    plan: compileChecked(plan),
    size: dimensions(brief),
    slots: { business_name: slot, phone: phoneSlot },
    expected: local.items.map(({ name, bounds, pointCount, fill }) => ({ name, bounds, pointCount, fill })),
    parts: logoParts,
    group: symbolGroup(brief),
    required: { business_name: brief.businessName, phone: brief.phone },
  };
}
export type Job = ReturnType<typeof nativeJob>;
export type Previous = { job: Job; ids: Record<string, string> };
const queue = new OperationQueue(1);

const receipt = z.object({
  version: z.enum(["v001", "v002"]),
  ids: z.record(z.string().min(1)),
  inventory: z.object({
    summary: z
      .object({
        items: z.number().int(),
        layers: z.literal(3),
        declared: z.number().int(),
        truncated: z.literal(false),
        errors: z.array(z.unknown()).max(0),
      })
      .passthrough(),
    pages: z.array(z.array(z.unknown())).min(1),
  }),
  before: InspectionSchema,
  inspection: InspectionSchema,
  bytes: z.number().positive(),
  reopened: z.literal(true),
  editedDuplicate: z.literal(true),
  preflight: z
    .object({
      passed: z.literal(true),
      truncated: z.literal(false),
      counts: z.object({ warning: z.literal(0), error: z.literal(0) }).passthrough(),
    })
    .passthrough(),
  png: z.array(z.object({ width: z.number(), bytes: z.number().positive() })).length(4),
  outline: z
    .object({
      candidateOnly: z.literal(true),
      textFrames: z.literal(0),
      converted: z.number().positive(),
      bytes: z.number().positive(),
    })
    .optional(),
});
const proof = z.object({
  application: z.string().min(1),
  version: z.string().min(1),
  versions: z.array(receipt).min(1),
  productionApproved: z.literal(false),
});

export function compileScript(
  jobs: Job[],
  mode: { base: string; resultPath: string; previous?: Previous } | { portable: true }
) {
  const portable = "portable" in mode;
  if (portable && (jobs.length !== 2 || jobs[0]?.version !== "v001" || jobs[1]?.version !== "v002"))
    throw Error("독립 실행에는 초안과 수정안이 필요합니다.");
  const read = (path: string) => readFileSync(resolve(path), "utf8");
  const mit = read("vendor/Illustrator-MCP/LICENSE");
  const extension = ["signage", "inventory", "checkpoint"].map((name) => read("jsx/" + name + ".jsx")).join("\n");
  const code = `/* Signage Agent - controlled dental proof. Generated from verified data only.
${mit}
*/
(function () {
${proofLibrary(extension)}
${extension}
var portable=${portable};
var command=${toJsxLiteral({ op: "signage_proof", args: { jobs, previous: portable ? undefined : mode.previous } })};
var base, resultPath, message;
function help(reason) {
  if (reason.indexOf("already open")>=0) return ${toJsxLiteral("열린 문서가 있어 실행하지 않았습니다. 기존 문서에 변경 사항은 없습니다.")};
  if (reason.indexOf("exact font")>=0 || reason.indexOf("Substitution")>=0) return ${toJsxLiteral("Pretendard ExtraBold 글꼴을 확인하세요. 대체 글꼴로 진행하지 않았습니다.")};
  if (reason.indexOf("UUID")>=0 || reason.indexOf("ambiguous")>=0) return ${toJsxLiteral("객체를 정확히 식별할 수 없어 수정을 중단했습니다.")};
  if (reason.indexOf("folder")>=0 || reason.indexOf("already exists")>=0) return ${toJsxLiteral("새 결과 폴더가 필요합니다. 쓰기 가능한 로컬 폴더에서 실행하세요.")};
  return ${toJsxLiteral("시안 검증이 중단되었습니다. 생성된 파일을 제작에 사용하지 마세요.")};
}
try {
  if (portable) {
    Sign.empty();
    base=new Folder(new File($.fileName).parent.fsName+"/illustrator-proof-"+new Date().getTime());
    Sign.check(!base.exists && base.create(),"Cannot create a new output folder.");
    resultPath=base.fsName+"/receipt.json";
  } else {
    base=new Folder(${toJsxLiteral(portable ? "" : mode.base)});
    resultPath=${toJsxLiteral(portable ? "" : mode.resultPath)};
  }
  Sign.newFile(resultPath);
  command.args.base=base.fsName;
  if (app.documents.length) {
    message=MCP.stringify({ok:false,error:{code:"VALIDATION_ERROR",message:"An Illustrator document is already open. No changes made."}});
    MCP.writeResult(resultPath,message);
  } else {
    message=MCP.main(command,resultPath);
  }
  Sign.check(new File(resultPath).exists && new File(resultPath).length>0,"Could not write receipt.");
  if (portable) alert(message.indexOf('"ok":true')===1 ?
    ${toJsxLiteral("시안 저장과 재열기 검사를 마쳤습니다. 제작 전 검토가 필요합니다.\n")} + base.fsName :
    help(message) + "\\n" + base.fsName + "\\n" + message.slice(0,400));
  return message;
} catch (e) {
  if (portable) alert(help(String(e.message||e))+"\\n"+String(e.message||e));
  else throw e;
}
}());
`;
  parse(code, { ecmaVersion: 3 });
  return code;
}

export function verifyEnvelope(raw: string) {
  const envelope = parseEnvelope(raw.replace(/^\uFEFF/, ""));
  if (!envelope.ok || envelope.warnings?.length)
    throw Error(envelope.error?.message ?? envelope.warnings?.join(", ") ?? "JSX 실행 실패");
  return proof.parse(envelope.data);
}

export type NativeReceipt = z.infer<typeof receipt>;

export function validateReceipt(row: NativeReceipt, job: Job, previous?: Previous) {
  if (
    row.version !== job.version ||
    row.inspection.source !== "illustrator" ||
    row.before.source !== "illustrator"
  )
    throw Error("Illustrator 실행 출처 또는 버전 불일치");
  if ((job.version === "v002" && !previous) || (job.version === "v001" && previous))
    throw Error("실기 버전 연결 오류");
  assertSameObjects(row.before.items, row.inspection.items, false);
  const { summary, pages } = row.inventory;
  if (
    summary.items !== summary.declared ||
    summary.items !== job.expected.length + 1 ||
    pages.flat().length !== summary.items + summary.layers
  )
    throw Error("계층 검사 결과 불일치");
  const ids = Object.values(row.ids);
  if (
    ids.length !== job.expected.length + 1 ||
    !row.ids[job.group] ||
    new Set(ids).size !== ids.length ||
    job.expected.some(
      (e) =>
        !row.ids[e.name] ||
        row.inspection.items.filter((i) => i.name === e.name && i.uuid === row.ids[e.name]).length !== 1
    ) ||
    (previous && Object.entries(row.ids).some(([key, id]) => previous.ids[key] !== id))
  )
    throw Error("실기 UUID 목록 불일치");
  if (
    row.inspection.items.length !== job.expected.length ||
    row.before.truncated ||
    row.before.failed.length ||
    row.before.warnings.length ||
    row.inspection.truncated ||
    row.inspection.failed.length ||
    row.inspection.warnings.length
  )
    throw Error("실기 검사 미완료");
  if (widths.some((w) => row.png.filter((p) => p.width === w).length !== 1)) throw Error("PNG 내보내기 기록 누락");
  if (
    job.version === "v002"
      ? !row.outline || row.outline.converted !== row.inspection.items.filter((i) => i.type === "TextFrame").length
      : !!row.outline
  )
    throw Error("아웃라인 확인 불가");
}

function checkFile(path: string, bytes: number) {
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size !== bytes || bytes === 0)
    throw Error("저장 증빙 불일치 " + path);
  const data = readLocal(path);
  if (path.endsWith(".ai") && (data.length < 1024 || data.subarray(0, 5).toString() !== "%PDF-"))
    throw Error("PDF 호환 저장 옵션과 AI 파일 헤더가 다릅니다.");
  return data;
}

export function nativeFiles(base: string, row: NativeReceipt) {
  const dir = safeDir(join(base, row.version));
  const hashes: Record<string, string> = {};
  const read = (name: string, bytes: number) => {
    const data = checkFile(join(dir, name), bytes);
    hashes[name] = hash(data);
    return data;
  };
  read("editable.ai", row.bytes);
  if (row.outline) {
    read("outline-review.ai", row.outline.bytes);
    if (hashes["outline-review.ai"] === hashes["editable.ai"]) throw Error("아웃라인과 편집본의 내용이 같습니다.");
  }
  const images = new Map<number, Buffer>();
  for (const w of widths) images.set(w, read(previewFile(w), row.png.find((p) => p.width === w)?.bytes ?? 0));
  return { images, hashes };
}

export async function liveStage(base: string, job: Job, previous?: Previous) {
  return queue.run(async () => {
    const detection = await detectIllustrator();
    if (!detection.automationAvailable || !detection.running || !detection.bridge)
      throw Error("BLOCKED · 설치되어 실행 중인 Illustrator를 찾지 못했습니다. 자동 실행하지 않습니다.");
    if (job.size.previewScalePercent > 776)
      throw Error("2400px 내보내기 배율이 너무 큽니다. 작업 축척을 더 크게 지정하세요.");
    const adapter =
      detection.bridge === "com"
        ? new ComAdapter({ autoLaunch: false })
        : new AppleScriptAdapter({ autoLaunch: false });
    const resultPath = join(base, job.version + "-receipt.json");
    if ([resultPath, resultPath.replace(/\.json$/, ".jsx"), join(base, job.version)].some((f) => existsSync(f)))
      throw Error("기존 실기 작업 경로에 쓸 수 없습니다.");
    const script = compileScript([job], { base, resultPath, previous });
    const timeoutMs = 180000;
    const raw = await withTimeout(
      adapter.execute({ op: "signage_proof", args: {}, script, resultPath, timeoutMs }),
      timeoutMs + 2000
    );
    const result = verifyEnvelope(raw);
    const row = result.versions[0]!;
    if (result.versions.length !== 1) throw Error("단일 버전이 아닙니다.");
    validateReceipt(row, job, previous);
    const { images } = nativeFiles(base, row);
    return { inspection: row.inspection, images, ids: row.ids, receipt: result };
  });
}
