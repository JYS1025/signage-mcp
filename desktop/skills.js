import {
  el,
  btn,
  icon,
  pic,
  modal,
  ask,
  call,
  wait,
  notice,
  row,
  between,
  note,
  text,
  choice,
  box,
  chip,
  header,
} from "./ui.js";
const sectors = { dental_clinic: "치과", academy: "학원", hospital: "병원", shop: "매장" };
export function openSkills(studio) {
  const { page, headings, apply } = studio;
  let scope = { source: "local", category: studio.form().category },
    last = null;
  async function discover() {
    const overview = await wait("업종별로 나눠 공통점과 예외를 찾고 있어요", () =>
      call("discover", { source: scope.source })
    );
    const d = modal("분석할 그룹 찾기", "medium");
    d.body.append(
      text((scope.source === "demo" ? "연습 자료" : "내 자료") + "에서 찾은 그룹"),
      note(
        "업종별로 먼저 살펴봅니다. 간판 종류나 분위기로 나눴을 때 다른 경향이 나타나면 따로 보여줍니다. 자동 등록하지 않습니다."
      )
    );
    for (const g of overview.suggestions) {
      const go = btn(
        g.missing ? "자료 보기" : "분석 보기",
        async () => {
          d.close();
          if (g.missing)
            return studio.nav("library", { filters: { source: g.scope.source, category: g.scope.category } });
          scope = g.scope;
          last = await call("study", { scope });
          await skills();
        },
        "button",
        "right"
      );
      d.body.append(
        el(
          "div",
          "skill-row",
          between(el("strong", "", g.label + " · " + g.count + "건"), go),
          note(g.missing ? "확인한 원본 " + g.missing + "건이 더 필요합니다." : g.why),
          ...(!g.missing ? [el("div", "chips", ...g.passed.map((t) => chip(t)))] : [])
        )
      );
    }
    if (!overview.suggestions.length)
      d.body.append(
        el(
          "div",
          "callout",
          "이 범위에는 업종을 확인할 수 있는 자료가 없어요. 자료실에서 예제를 불러오고 분류를 확인해 주세요."
        )
      );
    d.foot.append(btn("닫기", d.close));
    d.show();
  }
  async function evidence(study, key) {
    const d = modal("규칙을 뒷받침하는 사례", "wide");
    async function show(index) {
      const result = await call("evidence", { scope: study.scope, study: study.id, key, page: index });
      const grid = el("div", "evidence-grid");
      for (const item of result.items) {
        const art = el("div", "crop", pic(item.image, item.label));
        if (item.title && ["width", "height", "middle"].includes(key)) {
          const [x, y, w, h] = item.title;
          const mark = el("div", "title-region");
          Object.assign(mark.style, {
            left: x * 100 + "%",
            top: y * 100 + "%",
            width: w * 100 + "%",
            height: h * 100 + "%",
          });
          art.append(mark);
        }
        grid.append(
          el(
            "div",
            "evidence-card",
            el("div", "crop-frame", art),
            between(
              el("strong", "", item.split + " · " + item.value),
              chip(item.match ? "일치" : "예외 또는 미확인", item.match ? "success" : "warm")
            ),
            el("div", "file-label", item.label + " · " + item.page + "쪽")
          )
        );
      }
      d.body.replaceChildren(
        between(
          el("h3", "", result.title + " · " + result.display),
          note("전체 " + result.total + "건 · 예외 또는 미확인 " + result.exceptions + "건")
        ),
        note("예외와 별도 검증 사례를 먼저 보여줍니다. 이 화면의 자료는 외부로 보내지 않습니다."),
        grid
      );
      d.body.scrollTop = 0;
      d.foot.replaceChildren();
      if (index > 0) d.foot.append(btn("이전", () => show(index - 1)));
      if (index + 1 < result.pages) d.foot.append(btn("다음", () => show(index + 1)));
      d.foot.append(btn("닫기", d.close, "button ink"));
    }
    await show(0);
    d.show();
  }
  async function skills() {
    const registered = await call("skills");
    if (studio.active() !== "skills") return;
    const top = header(
      "디자인 스킬",
      "확인한 사례에서 반복된 특성을 찾고, 별도 사례로 검증해 두고 쓸 규칙을 만듭니다.",
      btn("자료실 열기", () => studio.nav("library"), "button", "library")
    );
    async function change(key, value) {
      if (value) scope[key] = value;
      else delete scope[key];
      last = null;
      await skills();
    }
    const groups = {
      source: { local: "내 자료", demo: "연습 자료" },
      category: sectors,
      kind: {
        "": "모든 간판 종류",
        wall: "벽면 간판",
        channel: "채널 문자",
        projecting: "돌출 간판",
        standing: "지주 간판",
        window: "유리창",
        indoor: "실내",
      },
      mood: {
        "": "모든 분위기",
        clean: "깔끔한",
        calm: "차분한",
        premium: "고급스러운",
        vivid: "선명한",
        friendly: "친근한",
      },
    };
    const controls = el(
      "div",
      "scope",
      ...Object.entries(groups).map(([k, v]) =>
        choice(v, scope[k] ?? "", headings[k], (value) => change(k, value))
      ),
      btn(
        "규칙 찾기",
        async () => {
          last = await call("study", { scope });
          await skills();
        },
        "button primary",
        "spark"
      )
    );
    const lab = el(
      "div",
      "lab",
      between(el("h2", "", "분석할 작업 선택"), btn("분석할 그룹 찾기", discover, "quiet", "search")),
      controls,
      note(
        "사용을 허용한 가로형 원본 5건 이상이 필요합니다. 같은 파일의 여러 페이지와 비슷한 저장본은 한 번만 셉니다."
      )
    );
    page.replaceChildren(top, lab);
    if (last) {
      const study = last;
      const outcome = el("div", "lab");
      outcome.append(
        between(
          el("h2", "", study.label + " · " + study.count + "건"),
          chip(
            study.status === "simulation" ? "연습 결과 · 등록 불가" : study.canPublish ? "승인 대기" : "보류",
            study.canPublish ? "success" : "warm"
          )
        )
      );
      if (study.count < study.minimum) {
        outcome.append(text(study.trace.at(-1).note), note(study.trace[1].note));
        if (scope.source === "demo" && !study.count)
          outcome.append(
            btn(
              "연습 자료 만들기",
              async () => {
                await wait("20개 사례를 만드는 중", () => call("seed"));
                last = await call("study", { scope });
                await skills();
              },
              "button",
              "layers"
            )
          );
        else
          outcome.append(
            btn(
              "해당 업종 자료 보기",
              () => studio.nav("library", { filters: { source: scope.source, category: scope.category } }),
              "button",
              "library"
            )
          );
      } else {
        outcome.append(note(study.trace[2].note + " " + study.trace[4].note));
        const picks = new Map(),
          coach = el("div", "callout");
        coach.hidden = true;
        const ai = btn(
          "AI에 검토 요청",
          () =>
            studio.ai.request("plan", { scope }, (r) => {
              if (r.study !== study.id) return;
              coach.replaceChildren(
                el("strong", "", "AI가 우선 선택한 항목"),
                text(r.summary),
                ...r.tests.map((t) => note(t.title + " · " + t.reason))
              );
              if (r.alternatives.length)
                coach.append(note("검증에서 탈락한 항목 대신 다른 통과 항목도 직접 선택할 수 있어요."));
              coach.hidden = false;
              for (const [k, v] of picks) v.node.classList.toggle("suggested", r.suggestions.includes(k));
            }),
          "button",
          "spark"
        );
        outcome.append(
          between(
            note(
              (study.canPublish ? "사용할 규칙에 체크하세요. " : "연습 또는 보류된 규칙은 등록할 수 없어요. ") +
                "AI 검토에는 분석 집계만 보냅니다."
            ),
            ai
          ),
          coach
        );
        const table = el("div", "rules");
        table.append(
          el(
            "div",
            "rule headings",
            ...["특성", "중앙값 또는 반복값", "분석 일치", "별도 검증", "결과", "근거"].map((label) =>
              el("span", "", label)
            )
          )
        );
        for (const r of study.rules) {
          const b = box(r.title, false);
          b.input.disabled = !r.pass || !study.canPublish;
          const peek = btn("사례", () => evidence(study, r.key), "link", "eye");
          peek.setAttribute("aria-label", r.title + " 사례 보기");
          const line = el(
            "div",
            "rule",
            b.node,
            el("span", "", r.display),
            text(r.train + "/" + r.trainTotal),
            text(r.check + "/" + r.checkTotal),
            chip(r.pass ? "통과" : "보류", r.pass ? "success" : ""),
            peek
          );
          line.title = r.reason;
          picks.set(r.key, { input: b.input, node: line });
          table.append(line);
        }
        const trail = el(
          "details",
          "",
          el("summary", "", "분석 과정과 근거 확인", icon("down")),
          ...study.trace.map((t) => note(t.stage + " · " + t.note)),
          ...study.evidence.map((e) => note(e.split + " · " + e.digest.slice(0, 14)))
        );
        outcome.append(
          table,
          trail,
          note(
            "너비와 높이는 전체 간판에 대한 비율입니다. %p는 허용한 비율 차이입니다. 작은 표본의 검토 결과를 실제 품질 점수로 쓰지 않습니다."
          )
        );
        if (study.canPublish) {
          const approve = btn(
            "선택한 스킬 등록",
            async () => {
              const keys = [...picks].filter(([, v]) => v.input.checked).map(([k]) => k);
              if (!keys.length) {
                notice("통과한 항목 중 사용할 규칙을 선택해 주세요.");
                return;
              }
              if (
                !(await ask(
                  "디자인 스킬을 등록할까요?",
                  text(
                    "선택한 " +
                      keys.length +
                      "개 항목을 이 컴퓨터에 저장합니다. 같은 범위의 이전 스킬은 보관하고 이 버전으로 바꿉니다."
                  ),
                  "등록"
                ))
              )
                return;
              await call("publish", { study: study.id, scope, keys });
              last = null;
              await skills();
              notice("선택한 스킬을 등록했습니다.");
            },
            "button primary",
            "ok"
          );
          outcome.append(between(note("선택한 시안에만 적용됩니다."), approve));
        }
      }
      page.append(outcome);
    }
    const saved = el("div", "lab", el("h2", "", "등록한 스킬"));
    if (!registered.length)
      saved.append(
        note("아직 등록한 스킬이 없어요. 자료실에서 분류를 확인하고 스킬 사용에 체크한 다음 규칙을 찾아보세요.")
      );
    for (const r of registered) {
      const options = row();
      const color = box("색상도 참고", false);
      if (r.valid) {
        if (r.rules.some((rule) => rule.key === "palette")) options.append(color.node);
        options.append(
          btn("폴더", () => call("revealSkill", { id: r.id }), "button", "folder"),
          btn("시안에 적용", () => apply({ skill: r.id, colors: color.input.checked }), "button primary", "pen")
        );
      }
      options.append(
        btn(
          "사용 중지",
          async () => {
            if (
              !(await ask(
                "스킬 사용을 중지할까요?",
                text("등록한 버전과 분석 기록은 이 컴퓨터에 보관합니다."),
                "중지"
              ))
            )
              return;
            await call("retire", { id: r.id });
            await skills();
          },
          "quiet"
        )
      );
      saved.append(
        el(
          "div",
          "skill-row",
          between(
            el(
              "div",
              "",
              el("strong", "", r.label),
              note(
                r.valid ? `근거 ${r.count}건 · ${r.rules.length}개 규칙` : "근거가 바뀌었어요. 다시 분석해 주세요."
              )
            ),
            options
          ),
          el("div", "chips", ...r.rules.map((t) => chip(t.title + " " + t.display)))
        )
      );
    }
    page.append(saved);
  }

  return skills();
}
