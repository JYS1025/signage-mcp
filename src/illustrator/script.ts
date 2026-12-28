import { readFileSync } from "node:fs";
import { parse } from "acorn";
import { toJsxLiteral } from "#mcp/illustrator/bridge/script-builder.js";
import { proofLibrary, proofOps } from "../library.js";
import type { Job } from "../native.js";
import { DeskError } from "../errors.js";
import { snapshot, describe, checkEdits, type Edit, type Snapshot } from "./selection.js";

export const problems = {
  version: "Illustrator 24 이상이 필요합니다. 객체의 고유 번호를 확인할 수 없어요.",
  document: "Illustrator에서 작업할 AI 파일을 열어 주세요.",
  saved:
    "현재 변경을 먼저 직접 저장한 뒤 로컬 .ai 파일을 선택해 주세요. 클라우드 문서와 256 MB 초과 파일은 지원하지 않아요.",
  selection: "검은 화살표(V)로 문자나 벡터 객체를 1~4개 선택해 주세요. 글자 입력 커서는 선택 대상이 아니에요.",
  kind: "레이어 바로 아래의 한 줄 문자나 벡터 도형·그룹을 선택하세요. 그룹 안의 글자, 마스크, 사진은 지원하지 않아요.",
  layer: "잠금, 숨김, 격리 편집, 안내선이나 클리핑이 있는 대상은 수정할 수 없어요.",
  limit: "객체 5,000개 이하의 문서와 단순한 벡터 그룹으로 먼저 확인해 주세요.",
  board: "일반 캔버스의 아트보드를 선택해 주세요. 대형 캔버스와 지나치게 작은 미리보기는 보류합니다.",
  linked: "외부 링크가 있는 문서입니다. 링크가 끊길 수 있어 사본을 만들지 않았어요.",
  text: "가로 한 줄 포인트 문자만 지원합니다. 새 문구는 한글·영문·숫자와 기본 기호로 60자까지 입력해 주세요.",
  phone: "전화번호는 02-0000-0000처럼 입력해 주세요.",
  mixed: "서식이 섞인 문자는 안전하게 조절하기 어려워요. 한 가지 서식의 문자를 선택해 주세요.",
  font: "서체, 문자나 자간을 확인하지 못했어요. 글꼴 대체를 확인해 주세요.",
  identity: "원본과 사본에서 같은 객체임을 확인하지 못했습니다. 이름으로 대체하지 않았어요.",
  stale: "문서나 선택이 달라졌거나 확인 시간이 지났어요. 선택을 다시 읽어 주세요.",
  destination: "로컬에 새 작업 폴더가 필요해요. 쓰기 권한과 여유 공간을 확인하세요.",
  ownership: "현재 작업 복사본을 확인할 수 없어 중단했습니다. Illustrator 창을 확인하세요.",
  copy: "복사본을 준비하지 못했어요. 저장 위치와 여유 공간을 확인해 주세요.",
  mismatch: "문서 크기, 레이어, 객체나 색상 모드가 일치하지 않아 중단했어요.",
  preview: "Illustrator에서 미리보기를 만들지 못했어요. 열려 있는 복사본과 작업 폴더를 확인해 주세요.",
  output: "수정본 저장을 확인하지 못했어요. 결과를 사용하기 전에 Illustrator 창을 확인하세요.",
  geometry: "예상한 위치나 크기와 일치하지 않아 중단했습니다.",
  others: "다른 객체의 변경을 감지했어요. 작업 복사본을 확인해 주세요.",
  outside: "객체가 현재 아트보드 밖으로 나갑니다. 이동 거리나 크기를 줄여 주세요.",
  overlap: "다른 객체와 겹침이 늘어났어요. 수정본을 저장하지 않았습니다. 열려 있는 사본을 확인하세요.",
  range: "크기는 75~125%, 자간 변화는 ±100, 이동은 문서 기준 ±500 mm 안에서 지정하세요.",
  unchanged: "바뀌는 값이 없어요. 수정할 항목을 확인해 주세요.",
  missingFont: "새 간판을 만들려면 Illustrator에 Pretendard ExtraBold가 필요합니다.",
  studySet:
    "선택한 업종 폴더의 저장된 비식별 AI 사본만 Illustrator에 열어 주세요. 다른 문서가 있으면 검토를 시작하지 않습니다.",
  studyBoard:
    "각 사본에서 가로세로비 2.8~7인 일반 아트보드를 선택하세요. 너무 작은 작업판은 PDF 호환 사본으로 검토하세요.",
  stopped:
    "Illustrator에서 검사를 마치지 못했어요. 열려 있는 창과 사본을 확인하세요. 자동으로 재시도하지 않습니다.",
};
export function problem(code: string) {
  return new DeskError(Object.hasOwn(problems, code) ? problems[code as keyof typeof problems] : problems.stopped);
}
type Call =
  | { op: "inspect"; privatePanel: boolean }
  | { op: "study"; files: { path: string; bytes: number }[] }
  | { op: "copy"; state: Snapshot; edits: Edit[]; folder: string; stamp: string }
  | { op: "create"; job: Job; folder: string; stamp: string };
export type Command = Call;
const read = (key: string) => readFileSync("jsx/" + key + ".jsx", "utf8");
export function compose(
  call: { op: "menu" } | { op: "lesson"; job: Job } | Command,
  report?: string,
  expiry = Date.now() + 85000
) {
  const menu = call.op === "menu" || call.op === "lesson",
    readOnly = call.op === "inspect" || call.op === "study",
    make = call.op === "create" || call.op === "lesson";
  if (!menu && (!report || !report.endsWith(".json"))) throw Error("응답 파일 누락");
  if (call.op === "copy") checkEdits(describe(snapshot.parse(call.state), true), call.edits);
  const extensions = [
    "selection",
    ...(call.op === "study"
      ? ["approve", "review-artwork"]
      : call.op !== "inspect" || !call.privatePanel
        ? [menu ? "menu-confirm" : "approve", "confirm"]
        : []),
    ...(!readOnly ? ["modify"] : []),
    ...(call.op === "menu" ? ["menu"] : []),
    ...(make ? ["signage", "inventory", "start-document"] : []),
    ...(call.op === "lesson" ? ["lesson"] : []),
  ]
    .map((key) => (key === "menu-confirm" ? read(key).trimEnd() : read(key)))
    .join("\n");
  const launch =
    call.op === "study"
      ? "return Guide.readBoards(args.files,new File(" + toJsxLiteral(report!) + ").parent,until);"
      : call.op === "lesson"
        ? "Guide.lesson(args.job);return {lesson:true};"
        : menu
          ? "Guide.menu();return {menu:true};"
          : readOnly
            ? (call.privatePanel
                ? ""
                : String.raw`if(!Guide.ask("선택한 항목을 MCP에 알려 줄까요?","연결한 프로그램에 위치, 크기와 항목 종류를 보냅니다.\n상호, 실제 문자, 파일명과 이미지는 보내지 않습니다.\n연결한 AI의 데이터 처리 기준을 확인하세요.","선택 정보 허용")) return {cancelled:true};`) +
              "Guide.guard(Guide.now()<=until,'stale');return Guide.capture();"
            : make
              ? String.raw`
   var j=args.job;
   if(!Guide.ask("새 Illustrator 문서를 만들까요?",Guide.clean(j.required.business_name)+"\n"+Guide.clean(j.required.phone||"")+"\n"+j.size.productionWidthMm+" × "+j.size.productionHeightMm+" mm   ·   1/"+j.size.enlargement+"\n새 문서를 열고 편집본과 미리보기를 보관합니다.\n"+args.folder,"새 문서 만들기"))return {cancelled:true};
   Guide.guard(Guide.now()<=until,"stale");
   return Guide.create(j,new Folder(args.folder),args.stamp);`
              : String.raw`
   Guide.guard(Guide.same(Guide.capture(),args.state),"stale");
   var folder=new Folder(args.folder);
   if(!Guide.confirmEdit(args.state,args.edits,folder))return {cancelled:true};
   Guide.guard(Guide.now()<=until,"stale");
   return Guide.changeCopy(args.state,args.edits,folder,args.stamp);`;
  const driver = `
var args=${toJsxLiteral(call)},until=${menu ? 0 : expiry},messages=${toJsxLiteral(problems)};
function runGuide(){
 Guide.guard(parseFloat(app.version)>=24,"version");
 ${launch}
}
var out,prior=app.coordinateSystem;
try{
 app.coordinateSystem=CoordinateSystem.DOCUMENTCOORDINATESYSTEM;
 out={ok:true,data:runGuide(),warnings:MCP.warnings};
}catch(e){
 var code=e.mcpCode;
 if(/exact font|Substitution/.test(String(e.message||e)))code="missingFont";
 if(!messages.hasOwnProperty(code))code="stopped";
 out={ok:false,error:{code:code,message:messages[code]}};
 ${menu ? 'alert(messages[code]+"\\n\\n새 작업 탭이 있으면 결과를 확인해 주세요.");' : ""}
}finally{
 app.coordinateSystem=prior;
 MCP.pinned=null;
}
${menu ? "return;" : `var text=MCP.stringify(out);MCP.writeResult(${toJsxLiteral(report)},text);return text;`}
`;
  const ops = make ? proofOps : readOnly ? [] : (["save_document_as", "export_png"] as const);
  // Only fixed source may affect the helper set. Artwork text and file names are data.
  const library = proofLibrary(extensions + (menu ? "" : "\nMCP.writeResult"), ops, false);
  const source = `/* 간판공방 · Illustrator selection companion. Fixed operations only.
${readFileSync("vendor/Illustrator-MCP/LICENSE", "utf8")}
*/
(function(){
${library}
${extensions}
${driver}
}());
`;
  parse(source, { ecmaVersion: 3 });
  return source;
}
