// Build the same offline manual for development, packaging and release verification.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const chapters = [
  [
    "시작하기",
    "예제로 연습해 보세요",
    "14-panel",
    "처음 켰을 때 보이는 Illustrator 도우미",
    [
      "Mac에서는 <b>간판공방</b>을 엽니다. Windows 시험본은 압축을 모두 풀고 안에 있는 <b>SignageStudio.exe</b>를 엽니다.",
      "작은 창에서 <b>예제로 연습하기</b>를 누릅니다. ‘Illustrator 연결 대기’로 표시되어도 연습할 수 있습니다.",
      "치아 모양 A, 서울바른치과 B, 전화번호 C가 보이면 준비가 끝났습니다.",
    ],
    "처음에는 두 쪽만 따라 해 보세요. 로그인과 Illustrator 없이 가능합니다. Windows는 실행 검증 전입니다. 보안 경고가 나오면 실행을 멈추세요.",
  ],
  [
    "세 항목 수정",
    "상호는 크게, 로고는 작게",
    "17-proposal",
    "연습용 간판의 변경 전후와 항목별 수치",
    [
      "연습 화면에서 <b>세 항목 한꺼번에</b>를 누릅니다. 아래의 <b>변경안 보기</b>를 누릅니다.",
      "상호를 5% 키우고 로고를 10% 줄입니다. 전화번호는 오른쪽으로 3 mm 옮깁니다. 변경 전후 이미지를 비교하세요.",
      "원하면 <b>수정하기</b>를 눌러 다시 조절합니다. 마음에 들면 <b>연습 적용</b>을 누릅니다.",
    ],
    "105%는 5% 확대, 90%는 10% 축소예요. 연습은 이 창 안에서만 진행되며 파일을 만들지 않습니다.",
  ],
  [
    "Illustrator 연결",
    "선택한 글자만 바꾸려면",
    "19-numeric",
    "연습용 상호의 크기를 108%로 정한 예",
    [
      "Illustrator에서 저장을 마친 시험용 <b>.ai</b>를 열고 <b>V</b>를 눌러 한 줄 포인트 문자를 선택합니다.",
      "도우미에서 <b>선택한 항목 읽기</b>를 누릅니다. 상호를 클릭한 뒤 크기에 <b>108</b>을 넣고 <b>변경안 보기</b>를 누릅니다.",
      "대상과 값이 맞으면 <b>복사본에 적용</b>을 누릅니다. Illustrator 안에서 저장 위치를 확인한 뒤 85초 안에 승인하세요.",
      "<b>결과 폴더</b>에서 수정 전후 PNG와 새 편집본을 확인하세요. 이동은 도면 mm 기준입니다.",
    ],
    "실제 Illustrator 연결은 아직 검증 전입니다. 고객 정보가 없는 시험 사본으로만 확인하세요. 응답이 늦으면 다시 누르기 전에 열린 탭과 폴더를 보세요.",
  ],
  [
    "새 간판",
    "상호와 제작 크기를 입력하세요",
    "01-editor",
    "왼쪽에 작업 메뉴, 가운데에 실물 비율 시안, 오른쪽에 제작 크기와 색을 표시한 화면",
    [
      "도우미에서 <b>새 간판</b>을 누릅니다. 오른쪽에서 업종과 상호를 넣습니다. 전화번호가 필요 없으면 비웁니다.",
      "가로 4 m, 세로 90 cm라면 <b>4000</b>과 <b>900</b>을 입력합니다. 색을 고르고 <b>시안 만들기</b>를 누르면 두 안이 저장됩니다.",
      "<b>비교</b>와 <b>멀리서 보기</b>로 살펴보세요. 원하는 안을 선택해 <b>PNG 저장</b>을 누릅니다. 이전 안은 <b>작업 기록</b>에서 엽니다.",
    ],
    "화면의 PNG는 검토용입니다. 편집할 도면은 ‘Illustrator로 보내기’에서 ‘새 문서로 보내기’를 선택합니다. 시험용 글꼴 Pretendard ExtraBold가 필요합니다.",
  ],
  [
    "자료 검색",
    "비슷한 간판을 찾아보세요",
    "06-library",
    "비슷한 순서로 정렬한 연습용 간판과 자료실 검색 필터",
    [
      "<b>자료실</b>에서 <b>연습 자료 불러오기</b>를 누르면 가상의 간판 20개가 생깁니다.",
      "업종과 주요 색을 선택하고 <b>특성 필터</b>에서 종류와 분위기를 고릅니다. 새 시안에서 <b>비슷한 작업</b>을 눌러 찾을 수도 있습니다.",
      "참고할 자료를 열고 <b>시안에 참고</b>를 누릅니다. 바뀌는 부분을 확인한 뒤 <b>입력에 반영</b>하고 <b>시안 만들기</b>로 저장하세요.",
    ],
    "다른 업체의 상호나 전화번호는 가져오지 않습니다. 도우미에서 문자를 선택했다면 ‘참고 자료와 스킬’로 상호 크기를 비교할 수도 있어요.",
  ],
  [
    "내 자료 분류",
    "상호가 있는 곳을 표시하세요",
    "07-review",
    "상호 외곽을 지정하고 업종과 사용 범위를 확인하는 화면",
    [
      "<b>자료실</b>에서 <b>폴더 등록</b>을 누르고 사용 권한이 있는 자료를 고릅니다. PNG, JPG, PDF와 PDF 호환으로 저장한 .ai를 읽습니다.",
      "자료를 클릭하고 업종, 간판 종류, 분위기와 로고 위치를 확인하세요. 상호 글자만 감싸도록 마우스로 드래그합니다.",
      "디자인 규칙을 찾는 데 써도 되는 자료만 <b>스킬 분석</b>에 체크합니다. <b>분류 저장</b>을 누릅니다.",
    ],
    "첫 분석은 이 컴퓨터에서 진행됩니다. 검색만 원하면 체크하지 마세요. 분류와 미리보기에는 고객 정보가 들어갈 수 있습니다.",
  ],
  [
    "디자인 스킬",
    "반복해서 쓴 배치를 찾아보세요",
    "08-skills",
    "분석 자료와 별도 검증 사례의 일치도를 보여 주는 규칙 검토 화면",
    [
      "<b>디자인 스킬</b>에서 <b>분석할 그룹 찾기</b>를 누릅니다. 업종과 범위를 고르고 <b>규칙 찾기</b>를 누릅니다.",
      "표의 <b>사례</b>에서 일치한 디자인과 예외를 살펴보세요. 통과한 항목 중 쓸 것만 골라 <b>선택한 스킬 등록</b>을 누릅니다.",
      "같은 업종의 새 간판에서 쓰려면 등록한 스킬의 <b>시안에 적용</b>을 누르고 변경 전후를 비교합니다.",
    ],
    "사용을 허용한 같은 업종의 서로 다른 가로형 원본이 최소 5건 필요합니다. 여러 번 저장한 같은 작업은 한 번만 셉니다. 연습 자료로 만든 규칙은 등록할 수 없습니다.",
  ],
  [
    "ChatGPT 로그인",
    "구독 계정으로 연결하세요",
    "15-panel-login",
    "도우미의 AI 연결 창과 ChatGPT 로그인 버튼",
    [
      "오른쪽 아래의 <b>AI 연결</b>에서 <b>ChatGPT</b>를 고르고 <b>Sign in with ChatGPT</b>를 누릅니다.",
      "브라우저에서 본인 계정으로 로그인하고 간판공방의 플랜 사용을 허용합니다. ‘사용 동의 필요’가 보이면 <b>플랜 사용 허용</b>을 누릅니다.",
      "간판공방에서 <b>예제로 연습하기</b>를 누르고 ‘상호를 조금 더 크게’라고 쓴 뒤 <b>AI 해석</b>을 누릅니다.",
      "보낼 내용을 확인하고 <b>ChatGPT에 보내기</b>를 누릅니다. 돌아온 제안은 직접 확인한 뒤 반영하세요.",
    ],
    "API 키는 필요 없습니다. 계정이 허용한 한도나 크레딧을 씁니다. ‘사용량 관리’에서 확인하세요. 권한이 없으면 로컬 작업을 계속할 수 있습니다.",
  ],
  [
    "Claude와 Gemini",
    "평소 쓰는 채팅으로 전달하세요",
    "59-chat-paste",
    "Gemini에 보낼 요청을 복사하고 답변을 넣는 창",
    [
      "<b>AI 연결</b>에서 <b>Claude</b> 또는 <b>Gemini</b>를 고릅니다. <b>직접 전달</b>을 누른 뒤 아래에서 선택합니다.",
      "예제에서 수정 요청을 쓰고 <b>AI 해석</b>을 누릅니다. 보낼 내용을 읽고 <b>계속</b>을 누릅니다.",
      "<b>요청문 복사하고 열기</b>를 누릅니다. 공식 사이트에 로그인하고 새 대화에 붙여넣으세요. 이미지는 따로 복사해 같은 대화에 넣습니다.",
      "전송한 뒤 답변 전체를 복사합니다. 간판공방의 빈칸에 붙여넣고 <b>답변 확인</b>을 누릅니다.",
    ],
    "공식 서비스의 한도와 추가 요금 설정이 적용됩니다. 복사 기록은 다른 기기에 남을 수 있어요. 허락 없는 고객 자료는 보내지 마세요.",
  ],
  [
    "도구 연결",
    "답변을 간판공방에서 바로 받으려면",
    "56-claude-extension",
    "Claude Desktop에서 쓸 확장을 준비하는 화면",
    [
      "공식 앱에서 로그인합니다. 간판공방의 <b>AI 연결</b>에서 Claude 또는 Gemini를 고르고 <b>도구 연결</b>을 누릅니다.",
      "<b>Claude</b>는 <b>Claude 확장 만들기</b>를 누릅니다. 열린 폴더에서 확장 파일을 두 번 클릭하고 Claude Desktop에서 설치를 확인하세요.",
      "<b>Gemini</b>는 <b>Antigravity에 도구 추가</b>를 누릅니다. 설정 변경을 확인하고 Antigravity에서 Gemini 모델을 고릅니다.",
      "서비스를 선택합니다. <b>AI 해석 → 계속</b>에서 연결 문장을 복사해 공식 앱의 새 대화에 붙여넣고 보냅니다. 제안이 오면 <b>답변 확인</b>을 누릅니다.",
    ],
    "연결 문장에는 5분 안에 한 번만 쓸 수 있는 코드가 있어요. 남에게 공유하지 마세요. 설치나 도구 사용이 제한되면 앞쪽의 직접 전달을 쓰세요.",
  ],
];

export const pageCount = chapters.length;
export function manualHtml() {
  const count = pageCount;
  const icon = readFileSync("desktop/mark.svg").toString("base64");
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none'; style-src 'unsafe-inline'; img-src data:">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>간판공방 시작하기</title>
<style>
:root{color-scheme:light dark;--ink:light-dark(#1e1e22,#f4f5fa);--sub:light-dark(#535663,#c0c1c8);--accent:light-dark(#005dbd,#88c4ff);--bg:light-dark(#fff,#1f1f22);--side:light-dark(#f4f5f8,#28282b);--line:light-dark(#dedfe4,#414147);--blue:light-dark(#edf4ff,#182e49)}
*{box-sizing:border-box}body{background:var(--bg);color:var(--ink);margin:0;font:18px/1.65 -apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;word-break:keep-all;overflow-wrap:anywhere;-webkit-font-smoothing:antialiased}
a{color:var(--accent);text-underline-offset:.22em}a:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
main{max-width:1360px;margin:auto;display:grid;grid-template-columns:229px minmax(0,1fr);gap:clamp(28px,5vw,78px);padding:0 4vw 0 0}
aside{padding:40px 16px 16px;background:var(--side);height:100dvh;overflow:auto;position:sticky;top:0;border-right:1px solid var(--line)}
.brand{display:flex;align-items:center;gap:9px;font-weight:690;font-size:23px;letter-spacing:-.045em;padding-left:4px}
.brand img{width:44px;height:44px}
aside p{font-size:14px;font-weight:570;padding:0 13px;color:var(--sub);margin:30px 0 9px}
nav a{display:flex;gap:14px;align-items:center;font-size:16px;font-weight:550;padding:9px 14px;text-decoration:none;color:var(--ink);border-radius:10px}
nav span{color:var(--accent);font-weight:650;font-size:15px;font-variant-numeric:tabular-nums}
nav a:hover{background:var(--line)}
header{padding:52px 0 33px}
header small,section small{color:var(--accent);font-weight:650;font-size:16px}
h1,h2{font-weight:715;letter-spacing:-.048em;line-height:1.25;text-wrap:balance}
h1{font-size:clamp(32px,3.7vw,51px);margin:10px 0 14px}
h2{font-size:clamp(25px,2.7vw,35px);margin:8px 0 24px}
header p{font-size:19px;color:var(--sub);margin:0;max-width:48em}
section{position:relative;border-top:1px solid var(--line);padding:44px 0;scroll-margin-top:8px}
.sheet{display:grid;gap:24px}
.panel .sheet{grid-template-columns:minmax(0,1fr) minmax(242px,32%);gap:clamp(24px,4vw,72px);align-items:start}
li{margin:0 0 13px;padding-left:7px}
li::marker,b{font-weight:650}li::marker{color:var(--accent);font-variant-numeric:tabular-nums}
ol{margin:0 0 24px;padding-left:1.45em}
.note{margin:0;padding:13px 17px;background:var(--blue);border-radius:13px;font-size:17px;color:var(--ink)}
img{display:block;width:100%;height:auto}figure{margin:0;min-width:0;align-self:center}
figure img{border-radius:13px;border:1px solid var(--line);box-shadow:0 6px 28px #10132510}
figcaption{margin-top:10px;color:var(--sub);text-align:center;font-size:14px}
.panel figure{max-width:328px;justify-self:center}
footer{padding:26px 0 50px;border-top:1px solid var(--line);color:var(--sub);font-size:16px}
footer h2{color:var(--ink);font-size:22px}
.back{font-size:16px;display:inline-block;margin-top:19px}
.running,.folio{display:none}
@media screen and (max-width:1000px){
main{display:block;padding:0 5vw}aside{height:auto;padding:22px 0 0;position:static;background:none;border:0}
aside p{display:none}nav{display:flex;gap:6px 8px;flex-wrap:wrap;margin:16px 0 5px}nav a{padding:6px 10px;gap:7px;background:var(--side);font-size:15px}nav span{font-size:14px}
header{padding:30px 0 26px}body,header p{font-size:17px}section{padding:30px 0}h2{margin-bottom:18px}
}
@media screen and (max-width:670px){.panel .sheet{grid-template-columns:1fr}.note{font-size:16px}.panel figure{width:min(86%,330px)}}
@page{size:A4 portrait;margin:14mm 15mm 12mm}
@media print{
:root{color-scheme:light}
*{print-color-adjust:exact;-webkit-print-color-adjust:exact}aside,header,footer,.back{display:none}
main{display:block;margin:0;padding:0;max-width:none}
body{font-size:13pt;line-height:1.48}
section{padding:0;height:268mm;border:0;break-after:page}section:last-of-type{break-after:auto}
.running,.folio{display:flex;align-items:center;justify-content:space-between;color:var(--sub);font-size:9.8pt}
.running{border-bottom:1px solid var(--line);padding-bottom:3mm;margin-bottom:7mm}
.folio{position:absolute;bottom:0;left:0;right:0;border-top:1px solid var(--line);padding:3mm 0 1mm}
.folio b{color:var(--ink);font-variant-numeric:tabular-nums}
section small{font-size:11pt}h2{font-size:21pt;margin:1.7mm 0 6mm}
.sheet{gap:6mm}
.panel .sheet{grid-template-columns:1fr 89mm;gap:8mm;align-items:start}
.panel h2{margin-bottom:12mm}.panel figure{width:89mm;max-width:none}
.panel .copy{font-size:13pt;line-height:1.54}
figure img{box-shadow:none;border-radius:2.5mm}figcaption{font-size:9pt;margin:2.5mm 0 0}
ol{margin-bottom:4mm}li{margin-bottom:2.5mm}.panel li{margin-bottom:5mm}
.note{font-size:12pt;padding:3mm 4mm;border-radius:2.5mm}
}
</style></head><body id="start"><main><aside>
<div class="brand"><img width="44" height="44" alt="" src="data:image/svg+xml;base64,${icon}">간판공방</div>
<p>따라 해 보기</p><nav aria-label="시작 안내 차례">${chapters.map(([n], i) => `<a href="#part${i + 1}"><span>${String(i + 1).padStart(2, "0")}</span>${n}</a>`).join("")}</nav></aside>
<div class="content">
<header><small>간판공방 0.4 · 시험판</small><h1>Illustrator 옆에서 간판 고치기</h1><p>작은 창에서 원하는 글자와 로고를 바꿔 보세요. 먼저 연습용 치과 간판으로 시작합니다. 로그인할 필요가 없습니다.</p></header>
${chapters
  .map(([name, head, file, desc, items, note], i) => {
    const img = readFileSync("docs/evidence/desktop/" + file + ".png"),
      w = img.readUInt32BE(16),
      h = img.readUInt32BE(20);
    return `<section id="part${i + 1}" class="${w < h ? "panel" : "studio"}" aria-labelledby="title${i}">
<div class="running"><b>간판공방 0.4 · 시험판</b><span>시작 안내 · Mac 화면 예시</span></div>
<small>${String(i + 1).padStart(2, "0")}　${name}</small><h2 id="title${i}">${head}</h2>
<div class="sheet"><div class="copy"><ol>${items.map((s) => `<li>${s}</li>`).join("")}</ol>
<p class="note">${note}</p></div>
<figure><img alt="${desc}" width="${w}" height="${h}" src="data:image/png;base64,${img.toString("base64")}"><figcaption>${desc}</figcaption></figure>
</div><a class="back" href="#start">차례로 돌아가기 ↑</a>
<div class="folio"><span>시험 화면 · 합성 자료 사용 · 제작 전 별도 검토 필요</span><b>${i + 1} / ${count}</b></div></section>`;
  })
  .join("")}
<footer><h2>사용 전에 확인하세요</h2><p>Apple Silicon Mac에서 확인한 시험판입니다. Windows 버전은 파일 구성만 확인했습니다. Apple 공증, 실제 Illustrator 연결과 계정 사용은 검증 전입니다. 보안 경고가 나오면 설정을 바꾸지 말고 실행을 멈춰 주세요.</p><p>화면은 합성 예시입니다. 내보내기 전에는 상호, 전화번호, 축척, 글꼴과 색상, 출력 조건을 직접 확인하세요.</p></footer>
</div></main></body></html>`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  mkdirSync("dist", { recursive: true });
  writeFileSync("dist/manual.html", manualHtml());
}
