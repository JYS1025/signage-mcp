import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";

const esc = (s) =>
  String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const options = (values) => [...new Set(values)].map((v) => `<option>${esc(v)}</option>`).join("");
const pct = (n) => Number((n * 100).toFixed(1)) + "%";
const logo = readFileSync("desktop/mark.svg").toString("base64");
export function galleryHtml(input, rules, wall) {
  const cats = ["치과", "학원", "병원", "매장"];
  const cards = [...input].sort(
    (a, b) =>
      cats.indexOf(a.category) - cats.indexOf(b.category) ||
      a.tone.localeCompare(b.tone, "ko") ||
      Number(b.name === "서울바른치과") - Number(a.name === "서울바른치과") ||
      a.name.localeCompare(b.name, "ko")
  );
  assert.equal(cards.length, 20);
  assert(
    cards.every(
      (c) =>
        c.id.startsWith("demo-") &&
        /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(c.image) &&
        Object.values(c.colors).every((s) => /^#[\dA-Fa-f]{6}$/.test(s)) &&
        c.role.length === 4 &&
        c.role.every((n) => Number.isFinite(n) && n >= 0 && n <= 1)
    )
  );
  const tags = (c) => [c.kind, c.mood, c.tone, c.tint, c.logo];
  const gallery = cards
    .map((c) => {
      const color = [c.colors.background, c.colors.primary, c.colors.accent];
      const [x, y, w, h] = c.role;
      return `<article data-category="${esc(c.category)}" data-tags="${esc(tags(c).join("|"))}" data-name="${esc(c.name)}">
   <button type="button" class="open" aria-haspopup="dialog" aria-label="${esc(c.name)} ${esc(c.category)} · ${esc(c.kind)} · ${esc(c.mood)} 크게 보기">
   <span class="photo"><span class="plate"><img src="${c.image}" alt="${esc(c.name)}"><span class="rect" style="left:${pct(x)};top:${pct(y)};width:${pct(w)};height:${pct(h)}"></span></span></span>
   <span class="name"><b>${esc(c.name)}</b><span class="dots" aria-hidden="true">${color.map((s) => `<span style="background:${s}"></span>`).join("")}</span></span>
   <span class="meta">${esc(c.category)} · ${esc(c.kind)} · ${esc(c.mood)}</span></button>
   <div class="detail" hidden>
   <ul>${[
     ["가로세로비", c.ratio + " 대 1"],
     ["상호 너비", pct(w)],
     ["상호 높이", pct(h)],
     ["로고 위치", c.logo],
   ]
     .map(([name, value]) => `<li>${name}<b>${esc(value)}</b></li>`)
     .join("")}</ul>
   <div class="palette">${color.map((v, i) => `<span><i style="background:${v}"></i>${["바탕", "주색", "보조색"][i]} ${v}</span>`).join("")}</div>
   </div>
   <button class="pick" type="button" aria-label="${esc(c.name)} 비교 선택" aria-pressed="false"><span aria-hidden="true">✓</span></button>
   </article>`;
    })
    .join("\n");
  const rows = rules.rules
    .map((r) => {
      const alt = wall.rules.find((t) => t.key === r.key);
      const column = (t) =>
        `<td>${esc(t.display)}</td><td><b class="${t.pass ? "yes" : "no"}">${t.pass ? "통과" : "보류"}</b> <small>${t.train}/${t.trainTotal} · ${t.check}/${t.checkTotal}</small></td>`;
      return `<tr><th scope="row">${esc(r.title)}</th>${column(r)}${column(alt)}</tr>`;
    })
    .join("");
  const css = readFileSync("desktop/gallery.css", "utf8");
  const code = readFileSync("desktop/gallery.js", "utf8").replace(/\r\n/g, "\n");
  const digest = createHash("sha256").update(code).digest("base64");
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8">
 <meta name="viewport" content="width=device-width,initial-scale=1">
 <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'sha256-${digest}'; base-uri 'none'; form-action 'none'">
 <title>간판공방 · 연습용 자료실</title><style>${css}</style></head><body style="--brand:url(data:image/svg+xml;base64,${logo})">
 <header><div><b>간판공방</b><span>연습용 자료실</span><a href="#study">디자인 스킬 분석 보기 ↓</a></div></header>
 <main>
 <h1>간판 예제 둘러보기</h1>
 <p>연습용으로 만든 간판 20개입니다. 간판을 누르면 자세히 볼 수 있고, 오른쪽 위의 원을 누르면 두 개를 비교할 수 있습니다.</p>
 <div class="bar" role="search" aria-label="자료실 검색">
 <input type="search" id="query" placeholder="상호나 특성 검색" aria-label="상호나 특성 검색">
 <select aria-label="업종" id="category"><option value="">전체 업종</option>${options(cats)}</select>
 <select aria-label="특성" id="attribute"><option value="">전체 특성</option>${options(cards.flatMap(tags))}</select>
 <button id="reset">초기화</button>
 </div>
 <div class="tools"><span id="count" role="status">20건</span><div class="actions">
 <button id="empty" hidden>선택 해제</button><button id="pair" disabled>두 간판 비교</button>
 </div></div>
 <noscript>검색과 비교를 쓰려면 스크립트가 지원되는 브라우저에서 여세요.</noscript>
 <div id="cards">${gallery}</div>
 <section id="study" aria-labelledby="lab">
 <strong>디자인 스킬 · 치과 사례</strong>
 <h2 id="lab">어떤 색 조합이 반복됐을까요?</h2>
 <p>치과 8건에서는 두 가지 색 조합이 섞여 있습니다. 이 중 벽면 간판 5건은 흰색·남색·청록색 조합이 같았습니다. 이 결과는 합성 예제에서만 확인했습니다.</p>
 <a href="#cards" id="walls">벽면 간판 5건만 보기 ↑</a>
 <div class="results"><table aria-label="치과 전체와 벽면 간판의 규칙 비교"><thead><tr><th scope="col">특성</th><th scope="col">치과 8건</th><th scope="col">분석 · 검증</th><th scope="col">치과 중 벽면 5건</th><th scope="col">분석 · 검증</th></tr></thead><tbody>${rows}</tbody></table></div>
 <p>숫자는 분석에 쓴 사례와 별도로 검증한 사례에서 각각 일치한 건수와 전체 건수입니다. %p는 허용한 비율 차이입니다. 상호 영역은 연습용으로 표시한 범위이며 제작 규격과 다를 수 있습니다.</p>
 <a href="#">맨 위로 ↑</a></section></main>
 <dialog aria-labelledby="inspect"><div class="tools"><h2 id="inspect">간판 보기</h2><button id="done" autofocus>완료</button></div><label><input type="checkbox" id="showBounds">상호 영역 표시</label>
 <div id="display"></div>
 <p>상호 너비와 높이는 간판 전체에서 차지하는 비율입니다. 색상은 미리보기에서 추정한 RGB입니다.</p>
 </dialog>
 <script>${code}</script></body></html>`;
}
