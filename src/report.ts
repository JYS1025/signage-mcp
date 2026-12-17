import { dimensions, type Brief } from "./brief.js";
import type { Evaluation } from "./quality.js";
import { previewFile } from "./render.js";

type Proof = { evaluation: Evaluation; images: Map<number, Buffer> };

// Self-contained and script-free. No server, external requests or client-side access to a project folder.
export function reviewHtml(b: Brief, reviews: Proof[], selection: string) {
  const dims = dimensions(b);
  const title = b.businessName.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
  const mock = reviews[0]!.evaluation.source === "local-fontkit";
  const subtitle = mock ? "로컬 모의 시안 · Illustrator 미실행" : "Illustrator 시안 · 저장 후 다시 열어 검사";
  const sections = reviews
    .map(({ evaluation, images }, i) => {
      const id = i ? "v002" : "v001";
      const g = evaluation.geometry;
      const normal = evaluation.observations[1]!;
      const url = (width: number) => {
        const png = images.get(width);
        if (!png) throw Error("비교 이미지 누락 " + previewFile(width));
        return "data:image/png;base64," + png.toString("base64");
      };
      return `<section aria-labelledby="${id}"><h2 id="${id}"><span class="num">${i ? "02" : "01"}</span>
      ${i ? "상호 크기와 자간 수정" : "초안"}${id === selection ? "<em>검토 추천</em>" : ""}
      <a href="${url(2400)}" download="${title}-${id}.png">PNG 저장 ↓</a></h2>
      <div class="proof"><img class="large" alt="${title} ${id} 전체 미리보기" src="${url(1200)}">
        <img class="small" alt="${title} ${id} 400픽셀" src="${url(400)}">
        <img class="tiny" alt="${title} ${id} 160픽셀" src="${url(160)}"></div>
      <div class="stats"><span>상호 <b>${g.fontSizePt.toFixed(1)} pt</b></span><span>자간 <b>${g.tracking > 0 ? "+" : ""}${g.tracking}</b></span>
      <span>좌우 여백 <b>${normal.margins.left} / ${normal.margins.right} px</b></span>
      <span>축소 글자 높이 <b>${g.thumbnailNamePx} px</b></span></div>
      </section>`;
    })
    .join("");
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
<title>${title} 간판 시안 비교</title><style>
*{box-sizing:border-box}body{margin:0;background:#f2f5f7;color:#112f54;font:16px/1.5 -apple-system,BlinkMacSystemFont,"Malgun Gothic",sans-serif;word-break:keep-all}
main{margin:28px auto;padding:0 26px;max-width:1254px}header,.row,.stats,h2{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
header{justify-content:space-between;border-bottom:1px solid #c6d1db;padding-bottom:18px}
h1,h2,p{margin:0}h1{font-size:clamp(23px,4vw,32px);letter-spacing:-.045em;line-height:1.3;margin-top:5px;overflow-wrap:anywhere}h2{font-size:18px;margin-bottom:11px;gap:9px;letter-spacing:-.035em}
p,.stats{font-size:14px;color:#455f74}strong{font-size:14px;color:#006965}header p{text-align:right;line-height:1.7}.num{color:#006e6d;font-size:14px;letter-spacing:.015em;font-variant-numeric:tabular-nums}
em{border-radius:5px;font-size:13px;font-style:normal;background:#d3f1ec;color:#006157;padding:3px 8px}
section{margin-top:22px}label{cursor:pointer;padding:8px 14px;border-radius:7px;font-size:14px;font-weight:600;color:#435c72}
input{position:absolute;opacity:0}#a:checked~.row label[for=a],#b:checked~.row label[for=b],#c:checked~.row label[for=c]{color:white;background:#112f54}
#a:focus-visible~.row label[for=a],#b:focus-visible~.row label[for=b],#c:focus-visible~.row label[for=c],a:focus-visible{outline:3px solid #009d99;outline-offset:3px}
.row{gap:3px;margin:17px 0}.row span{font-size:14px;margin-right:10px;color:#415970}
.proof{display:grid;grid-template-columns:minmax(0,1fr);place-items:center;border:1px solid #d4dfe5;background:${b.background};border-radius:10px;overflow:hidden;min-height:110px}
img{display:none;max-width:100%;height:auto}
#a:checked~section .large,#b:checked~section .small,#c:checked~section .tiny{display:block}
.stats{margin-top:9px;gap:18px;font-variant-numeric:tabular-nums}b{color:#153454;font-weight:600}
a{color:#006864;font-weight:600;margin-left:auto;font-size:14px;text-decoration:none;padding:4px 0}a:hover{text-decoration:underline}
footer{border-top:1px solid #c6d1db;margin:24px 0;padding:16px 0;color:#445b70;font-size:14px}
@media(max-width:640px){main{margin:18px auto;padding:0 12px}.stats{display:grid;grid-template-columns:1fr 1fr;gap:4px;font-size:12px}
.row span{display:none}.proof{min-height:76px}header p{text-align:left;font-size:13px}h2{font-size:16px;gap:6px}a,em,footer{font-size:12px}em{padding:3px 5px}label{padding:9px 12px}}
@media print{.row,a,input{display:none}body{background:white}section{break-inside:avoid}main{padding:0}}
</style></head><body><main><header><div><strong>${subtitle}</strong><h1>${title} 간판 시안 비교</h1></div>
<p>실물 <b>${dims.productionWidthMm} × ${dims.productionHeightMm} mm</b><br>작업 ${dims.documentWidthMm} × ${dims.documentHeightMm} mm · ${dims.workingScale}배</p></header>
<input id="a" type="radio" name="size" checked aria-label="전체"><input id="b" type="radio" name="size" aria-label="400픽셀"><input id="c" type="radio" name="size" aria-label="160픽셀">
<div class="row"><span>같은 크기로 비교</span><label for="a">전체 보기</label><label for="b">400 px</label><label for="c">160 px</label></div>
${sections}
<footer>좌우 여백은 가로 1,200 px, 축소 글자 높이는 가로 160 px 이미지에서 측정했습니다. 자간은 1/1,000 em 단위입니다.
<br>기존 작업물을 참조하지 않고 시험용 심볼로 만든 RGB 시안입니다. ${mock ? "Illustrator에서 글자 폭과 색이 달라질 수 있습니다." : "제작 업체의 출력 조건과 색상, 축척 및 재단 여백을 확인해 주세요."} 제작 전 별도 검토가 필요합니다.</footer></main></body></html>`;
}
