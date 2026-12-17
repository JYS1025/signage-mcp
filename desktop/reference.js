import {
  el,
  btn,
  swatch,
  pic,
  modal,
  ask,
  call,
  notice,
  row,
  between,
  note,
  text,
  choice,
  box,
  chip,
} from "./ui.js";
const titles = { category: "업종", kind: "간판 종류", mood: "분위기", logo: "로고 위치" };
const ratio = (x) => Number(x.toFixed(2)) + " 대 1";
const pct = (v) => (v * 100).toFixed(1) + "%";
export function inspectReference(e, currentLabels, refresh, { ai, apply }) {
  const o = e.observed,
    m = e.review ?? e.estimated;
  const demo = e.source === "demo",
    d = modal(demo ? "연습 사례 보기" : "분류와 상호 영역 확인", "wide");
  const selects = {},
    grid = el("div", "grid-2");
  for (const key of Object.keys(titles)) {
    const select = choice(currentLabels[key], m[key], titles[key]);
    select.disabled = demo;
    selects[key] = select;
    grid.append(el("label", "field", titles[key], select));
  }
  const count = el("input");
  count.type = "number";
  count.value = m.nameLength ?? "";
  count.min = 1;
  count.max = 60;
  count.disabled = demo;
  count.placeholder = "선택";
  const tags = el("input");
  tags.value = m.tags.join(", ");
  tags.disabled = demo;
  tags.placeholder = "예) 소아, 교정";
  grid.append(el("label", "field", "상호 글자 수", count), el("label", "field", "태그 · 쉼표로 구분", tags));
  const picture = pic(e.image, e.file),
    bounds = el("div", "title-region"),
    canvas = el("div", "crop", picture, bounds);
  let title = m.title ? m.title.slice() : null;
  const boxInfo = note("");
  boxInfo.setAttribute("aria-live", "polite");
  const classify = el("div", "classification");
  d.host.classList.add("review-sheet");
  function show() {
    bounds.hidden = !title;
    if (title) {
      const [x, y, w, h] = title;
      Object.assign(bounds.style, {
        left: x * 100 + "%",
        top: y * 100 + "%",
        width: w * 100 + "%",
        height: h * 100 + "%",
      });
      boxInfo.textContent = `상호 너비 ${pct(w)} · 높이 ${pct(h)}`;
      boxInfo.title = `왼쪽 ${pct(x)} · 위 ${pct(y)}`;
      canvas.setAttribute("aria-description", boxInfo.title + " · " + boxInfo.textContent);
    } else {
      boxInfo.textContent = "상호 영역 미지정";
      boxInfo.title = "";
      canvas.setAttribute("aria-description", boxInfo.textContent);
    }
  }
  const confirmed = box(
    "이 자료의 상호 영역과 분류를 확인했고 스킬 분석에 사용합니다.",
    !!m.allowLearning && !demo
  );
  if (!demo) {
    let start;
    function point(evt) {
      const rect = picture.getBoundingClientRect(),
        clamp = (a) => Math.min(1, Math.max(0, a));
      return [clamp((evt.clientX - rect.left) / rect.width), clamp((evt.clientY - rect.top) / rect.height)];
    }
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "group");
    canvas.setAttribute(
      "aria-label",
      "상호 영역. 방향키로 이동, Shift와 방향키로 크기 조절. 영역이 없으면 Enter로 시작"
    );
    const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
    const setTitle = (box) => {
      title = box;
      show();
      confirmed.input.checked = false;
    };
    canvas.onkeydown = (evt) => {
      if (evt.metaKey || evt.ctrlKey || evt.altKey || evt.isComposing) return;
      if (!title && evt.key === "Enter") {
        evt.preventDefault();
        setTitle([0.2, 0.25, 0.6, 0.5]);
        return;
      }
      const shift = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowRight: [1, 0], ArrowLeft: [-1, 0] }[evt.key];
      if (!title || !shift) return;
      evt.preventDefault();
      const [dx, dy] = shift.map((v) => v * 0.01);
      const [x, y, w, h] = title;
      setTitle(
        evt.shiftKey
          ? [x, y, clamp(w + dx, 0.031, 1 - x), clamp(h + dy, 0.031, 1 - y)]
          : [clamp(x + dx, 0, 1 - w), clamp(y + dy, 0, 1 - h), w, h]
      );
    };
    canvas.onpointerdown = (evt) => {
      if (evt.button !== 0) return;
      evt.preventDefault();
      window.getSelection()?.removeAllRanges();
      canvas.focus({ preventScroll: true });
      start = point(evt);
      canvas.setPointerCapture(evt.pointerId);
    };
    canvas.onpointermove = (evt) => {
      if (!start) return;
      const [x0, y0] = start,
        [x, y] = point(evt),
        w = Math.abs(x - x0),
        h = Math.abs(y - y0);
      if (w > 0.03 && h > 0.03) {
        setTitle([Math.min(x, x0), Math.min(y, y0), w, h]);
      }
    };
    canvas.onpointerup = canvas.onpointercancel = () => {
      start = null;
    };
  }
  show();
  const sourceLabel = o.unit === "px" ? "이미지 픽셀" : "PDF 페이지";
  const line = note(
    `${sourceLabel} ${Math.round(o.width)} × ${Math.round(o.height)} · ${ratio(o.ratio)} · 글자색 후보 대비 ${o.contrast.toFixed(1)} 대 1`
  );
  const palette = row(
    ...[o.colors.background, o.colors.primary, o.colors.accent].filter(Boolean).map((v) => row(swatch(v), note(v)))
  );
  const measured = el("div", "inspected", el("div", "crop-frame", canvas), line, palette);
  if (!demo)
    measured.append(
      note(
        "분류 단서 · " +
          e.basis
            .map(
              (k) =>
                ({
                  pixels: "이미지",
                  filename: "폴더·파일 이름",
                  "pdf-text": "PDF 글자",
                  vision: "기기 내 문자 인식",
                  conflicting: "업종 불일치, 직접 확인 필요",
                })[k] ?? k
            )
            .join(" · ")
      )
    );
  const color = box("참고할 색상도 적용", o.validPalette);
  color.input.disabled = !o.validPalette;
  const status = chip(
    demo ? "연습 전용" : e.review ? "사용자 확인" : "분류 추정",
    !demo && !e.review ? "warm" : "success"
  );
  d.body.append(
    between(el("h3", "", e.file + (e.format === "pdf" || e.format === "ai" ? " · " + e.page + "쪽" : "")), status),
    measured
  );
  if (e.match) {
    const p = e.match.parts;
    d.body.append(
      note(
        `유사 자료 검색 근거 · 업종 ${p.category ? "일치" : "다름"}, 비율 ${p.aspect}/22, 색상 ${p.tint + p.background}/18, ${e.match.featureDistance != null ? "이미지 특징과 " : ""}명암 배치 ${p.visual}/13. 검색 순위에만 씁니다.`
      )
    );
  }
  measured.append(
    between(
      boxInfo,
      demo
        ? note("연습용으로 만든 사례입니다.")
        : btn(
            "영역 지우기",
            () => {
              title = null;
              confirmed.input.checked = false;
              show();
            },
            "quiet",
            "close"
          )
    )
  );
  if (!demo)
    measured.append(
      note(
        "상호만 드래그하세요. 영역을 선택하고 방향키로 옮기거나 Shift와 방향키로 크기를 조절할 수 있습니다. 새 영역은 Enter로 시작하세요."
      )
    );
  if (!demo) {
    classify.append(
      confirmed.node,
      note("체크를 해제하고 저장하면 스킬 분석에서 빠집니다. 이미 만든 스킬은 근거를 다시 확인합니다.")
    );
    d.foot.append(
      btn(
        "AI로 분류 제안",
        () =>
          ai.request("classify", { id: e.id }, (r) => {
            for (const k of Object.keys(selects)) selects[k].value = r.proposed[k];
            count.value = r.proposed.nameLength ?? "";
            title = r.proposed.title;
            confirmed.input.checked = false;
            show();
            status.textContent = "AI 제안 · 확인 전";
          }),
        "button",
        "spark"
      )
    );
  }
  classify.prepend(grid);
  d.body.append(classify);
  if (!demo)
    measured.append(
      between(
        note("제외해도 원본은 유지됩니다."),
        btn(
          "자료실에서 제외",
          async () => {
            if (
              !(await ask(
                "자료실에서 이 파일을 제외할까요?",
                text(
                  "이 파일의 모든 페이지, 미리보기, 분류와 이미지 특징을 자료실에서 지웁니다. 이 자료에 의존한 스킬은 다시 확인해야 합니다. 원본 파일, 저장한 시안, 폴더 등록 기록은 유지됩니다."
                ),
                "자료실에서 제외"
              ))
            )
              return;
            const { removed } = await call("forget", { id: e.id });
            d.close();
            await refresh(true);
            notice("자료실에서 " + removed + "건을 제외했어요. 원본은 유지했습니다.");
          },
          "quiet"
        )
      )
    );
  const review = () => ({
    ...Object.fromEntries(Object.entries(selects).map(([k, v]) => [k, v.value])),
    title,
    nameLength: count.value ? count.valueAsNumber : null,
    tags: [
      ...new Set(
        tags.value
          .split(/[,，]/)
          .map((v) => v.trim())
          .filter(Boolean)
      ),
    ],
    verified: true,
    allowLearning: confirmed.input.checked,
  });
  grid.oninput = () => {
    confirmed.input.checked = false;
  };
  const original = JSON.stringify(review());
  d.foot.append(
    color.node,
    btn(
      "시안에 참고",
      async () => {
        if (!demo && original !== JSON.stringify(review())) {
          if (
            !(await ask(
              "변경한 분류를 저장할까요?",
              text(
                confirmed.input.checked
                  ? "상호 영역과 분류를 저장하고 이 자료를 스킬 분석에 포함합니다."
                  : "분류를 저장하고 스킬 분석에서는 제외합니다."
              ),
              "저장하고 참고"
            ))
          )
            return;
          await call("review", { id: e.id, review: review() });
          await refresh();
        }
        return apply({ item: e.id, colors: color.input.checked }, d.close);
      },
      demo ? "button primary" : "button",
      "pen"
    )
  );
  if (!demo)
    d.foot.append(
      btn(
        "분류 저장",
        async () => {
          await call("review", { id: e.id, review: review() });
          d.close();
          await refresh();
          notice("분류와 사용 범위를 저장했어요.");
        },
        "button primary",
        "ok"
      )
    );
  d.show();
}
