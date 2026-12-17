import {
  el,
  btn,
  icon,
  swatch,
  pic,
  modal,
  ask,
  call,
  action,
  wait,
  notice,
  row,
  between,
  note,
  text,
  choice,
  time,
  chip,
  header,
  empty,
} from "./ui.js";
import { inspectReference } from "./reference.js";
const extra = ["kind", "mood", "shape", "tone", "logo", "format", "state"];
function showReport(report, after) {
  const d = modal("폴더 분석 결과", "medium");
  d.body.append(
    el("h3", "", `새 파일 ${report.added}개 · 미리보기 ${report.pages}건`),
    note(`같은 원본 ${report.duplicates}개와 연결 파일 ${report.skippedLinks}개를 건너뛰었습니다.`)
  );
  if (report.issues.length) {
    const list = el("div", "issue-list");
    for (const v of report.issues)
      list.append(
        between(
          text(v.file),
          note(
            { illustrator: "Illustrator 또는 별도 PNG 필요", decode: "미리보기 확인 필요", size: "96MB 초과" }[
              v.reason
            ]
          )
        )
      );
    d.body.append(
      el(
        "div",
        "callout warm",
        "미리보기를 만들지 못한 자료가 " +
          report.issues.length +
          "개 있어요. AI 파일은 PDF 호환 저장본이나 PNG 미리보기를 준비해 주세요."
      ),
      list
    );
  }
  d.body.append(note("분석한 미리보기와 분류 정보는 이 컴퓨터에만 저장했습니다. 원본은 그대로 뒀습니다."));
  if (after)
    d.foot.append(
      btn(
        "같은 폴더 다시 선택",
        async () => {
          d.close();
          await after();
        },
        "button",
        "refresh"
      )
    );
  d.foot.append(btn("확인", d.close, "button ink"));
  d.show();
}

export function libraryPage(studio) {
  const { page, headings } = studio;
  let query = {},
    similar,
    requestNumber = 0;
  async function intake(demo, batch) {
    const report = await wait(
      demo ? "연습 자료를 만드는 중이에요" : "선택한 폴더를 이 컴퓨터에서 분석하고 있어요",
      () => call(demo ? "seed" : "import", { batch })
    );
    if (!report) return;
    query = { source: demo ? "demo" : "local", page: 0 };
    similar = null;
    await library();
    if (demo) notice("연습 자료 " + report.added + "건을 추가했어요. 실제 규칙 등록에는 쓰지 않습니다.");
    else showReport(report);
  }
  function addBtn() {
    return btn("폴더 등록", () => intake(false), "button primary", "plusFolder");
  }
  function demoBtn() {
    return btn("연습 자료 불러오기", () => intake(true), "button", "layers");
  }
  async function library(focusSearch = false, preferPersonal = false) {
    const id = ++requestNumber;
    const result = await call("catalog", { filters: query, similar, preferPersonal });
    if (studio.active() !== "library" || id !== requestNumber) return;
    if (preferPersonal && result.effectiveSource) query.source = result.effectiveSource;
    const { total, filtered, items, local, pending, approved, batches } = result;
    const currentLabels = {
      ...result.labels,
      source: { local: "내 자료", demo: "연습 자료" },
      format: { ai: "AI", pdf: "PDF", jpg: "JPG", jpeg: "JPEG", png: "PNG" },
      state: { pending: "확인 전", reviewed: "확인 완료", learning: "스킬에 사용" },
    };
    const previous = batches.length
      ? btn(
          "등록 기록",
          () => {
            const d = modal("최근 폴더 등록", "medium");
            for (const b of batches)
              d.body.append(
                between(
                  el(
                    "div",
                    "",
                    el("strong", "", b.name),
                    note(
                      time(b.date) + " · 새 파일 " + b.report.added + "개 · 보류 " + b.report.issues.length + "개"
                    )
                  ),
                  row(
                    btn("결과", () => {
                      d.close();
                      showReport(b.report, () => intake(false, b.id));
                    }),
                    btn(
                      "기록 지우기",
                      async () => {
                        if (
                          !(await ask(
                            "등록 기록을 지울까요?",
                            text(
                              "이 폴더를 등록한 경로와 결과 기록을 지웁니다. 자료실의 예제와 원본 파일은 유지됩니다."
                            ),
                            "기록 지우기"
                          ))
                        )
                          return;
                        await call("forgetBatch", { id: b.id });
                        d.close();
                        await library();
                      },
                      "quiet"
                    )
                  )
                )
              );
            d.show();
          },
          "quiet",
          "clock"
        )
      : null;
    const top = header(
      "디자인 자료실",
      `내 자료 ${local}건 · 확인 전 ${pending}건 · 스킬 사용 동의 ${approved}건`,
      previous,
      total && local === total ? demoBtn() : null,
      addBtn()
    );
    if (!total) {
      page.replaceChildren(
        top,
        empty(
          "library",
          "기존 간판을 한곳에서 찾아보세요",
          "AI · PDF · PNG · JPG 폴더를 선택하면 원본을 보존하고, 업종과 색상, 배치별로 나눕니다. 연습 자료 20개로 먼저 둘러볼 수 있어요.",
          demoBtn(),
          addBtn()
        ),
        el(
          "div",
          "page-bottom",
          icon("lock"),
          "기본 분석은 이 컴퓨터에서 진행합니다. AI 파일은 PDF 호환 미리보기가 필요합니다."
        )
      );
      return;
    }
    const search = el("input");
    search.type = "search";
    search.placeholder = "파일명, 업종, 태그 검색";
    search.value = query.query || "";
    search.setAttribute("aria-label", search.placeholder);
    let timer;
    search.id = "find-reference";
    search.oninput = () => {
      clearTimeout(timer);
      timer = setTimeout(
        () =>
          action(() => {
            if (!search.isConnected || studio.active() !== "library") return;
            query.query = search.value;
            query.page = 0;
            return library(true);
          }),
        240
      );
    };
    function selectFilter(key, values = query) {
      return choice(
        { "": headings[key], ...currentLabels[key] },
        values[key] ?? "",
        headings[key],
        async (value) => {
          if (value) values[key] = value;
          else delete values[key];
          if (values === query) {
            query.page = 0;
            await library();
          }
        }
      );
    }
    const count = extra.filter((k) => query[k]).length;
    const more = btn(
      count ? "특성 " + count : "특성 필터",
      () => {
        const next = { ...query };
        const d = modal("특성으로 찾기", "medium");
        d.body.append(
          el("div", "grid-2", ...extra.map((k) => el("label", "field", headings[k], selectFilter(k, next))))
        );
        d.foot.append(
          btn("전체 해제", async () => {
            for (const k of extra) delete query[k];
            query.page = 0;
            d.close();
            await library();
          }),
          btn(
            "적용",
            async () => {
              query = { ...next, page: 0 };
              d.close();
              await library();
            },
            "button primary"
          )
        );
        d.show();
      },
      "button",
      "sliders"
    );
    const reset = async () => {
      query = {};
      similar = null;
      await library();
    };
    const filters = el(
      "div",
      "filters",
      el("label", "search", icon("search"), search),
      selectFilter("source"),
      selectFilter("category"),
      selectFilter("tint"),
      more,
      btn("초기화", reset, "quiet")
    );
    const refresh = (reset = false) => {
      if (reset) query.page = 0;
      return library();
    };
    const box = el("div", "cards");
    for (const e of items) {
      const m = e.review ?? e.estimated,
        o = e.observed;
      const card = btn("", () => inspectReference(e, currentLabels, refresh, studio), "asset");
      card.title = e.file;
      const palette = row(...[o.colors.primary, o.colors.accent, o.colors.background].filter(Boolean).map(swatch));
      const status =
        e.source === "demo"
          ? chip("연습")
          : e.review
            ? chip(e.review.allowLearning ? "스킬 사용" : "확인 완료", "success")
            : chip("추정", "warm");
      const badges = el(
        "div",
        "chips",
        ...[
          currentLabels.shape[o.shape],
          currentLabels.tint[o.tint],
          m.logo !== "unknown" && currentLabels.logo[m.logo],
          m.mood !== "unknown" && currentLabels.mood[m.mood],
        ]
          .filter(Boolean)
          .map((x) => chip(x))
      );
      const heading =
        e.file.replace(/\.[^.]+$/, "") + (e.format === "pdf" || e.format === "ai" ? " · " + e.page + "쪽" : "");
      card.append(
        el("div", "asset-art", pic(e.image, heading), status),
        el(
          "div",
          "asset-body",
          between(el("strong", "", currentLabels.category[m.category]), palette),
          el("div", "file-label", heading),
          badges
        )
      );
      box.append(card);
    }
    const jump = async (delta) => {
      query.page = (query.page ?? 0) + delta;
      await library();
      page.scrollTop = 0;
    };
    const pager = row();
    const index = query.page ?? 0,
      max = Math.ceil(filtered / 18);
    if (max > 1) {
      const prev = btn("이전", () => jump(-1)),
        next = btn("다음", () => jump(1));
      prev.disabled = !index;
      next.disabled = index + 1 === max;
      pager.append(prev, note(index + 1 + " / " + max), next);
    }
    const countLine = between(
      note(`${filtered}건 · ${similar ? "현재 시안과 비슷한 순서" : "최근 등록 순서"}`),
      pager
    );
    page.replaceChildren(top, filters);
    if (similar)
      page.append(
        el(
          "div",
          "match-info",
          row(
            icon("search"),
            text(query.source === "local" ? "현재 시안과 비슷한 내 자료" : "현재 시안과 비슷한 자료"),
            note(
              "업종 · 비율 · 색상 · " +
                (items.some((e) => e.match?.featureDistance != null) ? "이미지 특징 · " : "") +
                "명암 배치 · 로고 · 글자 수"
            )
          ),
          btn(
            "유사도 정렬 해제",
            async () => {
              similar = null;
              query.page = 0;
              await library();
            },
            "quiet",
            "close"
          )
        )
      );
    page.append(
      countLine,
      items.length
        ? box
        : empty(
            "search",
            "조건에 맞는 자료가 없어요",
            "검색어 또는 특성 필터를 바꿔 보세요.",
            btn("전체 자료", reset, "button primary")
          )
    );
    if (focusSearch) {
      search.focus();
      search.setSelectionRange(search.value.length, search.value.length);
    }
  }

  return async function open(opts) {
    similar = opts?.similar;
    query = opts?.filters ?? {};
    await library(false, !!similar);
  };
}
