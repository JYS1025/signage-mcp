import {
  $,
  el,
  btn,
  between,
  row,
  icon,
  modal,
  choice,
  pic,
  note,
  text,
  call,
  wait,
  action,
  listen,
  notice,
  ask,
} from "./ui.js";

const sample = "상호명을 5% 키우고 로고는 10% 줄여 줘. 전화번호는 오른쪽 3mm 옮겨 줘.";
const categories = { dental_clinic: "치과", academy: "학원", hospital: "병원", shop: "매장" };
const rounded = (x) => Number(x.toFixed(2)).toLocaleString("ko-KR");
const pct = (x) => (x ? rounded(x * 100) + "%" : "");
const mm = (pt) => rounded((pt * 25.4) / 72);
const title = (i) => i.label || (i.role === "vector" ? "벡터 도형" : "선택 문자");
const lead = (index, title, detail) =>
  el("div", "step", el("span", "step-index", index), el("div", "", el("strong", "", title), note(detail)));
const block = (name, ...children) => el("section", "panel-card " + name, ...children);
const marker = (name, style = "") => el("span", "pill " + style, name);
const capture = (image, caption) => el("figure", "panel-art", el("figcaption", "", caption), pic(image, caption));
const make = (id, title, fn, style, shape) => {
  const a = btn(title, fn, style, shape);
  a.id = id;
  return a;
};
export function companion(ai, nav) {
  const body = $("#panel-action"),
    parent = $("#panel-body"),
    connection = $("#connection"),
    pin = $("#float");
  let selection = null,
    ready = false;
  const showBody = (...nodes) => {
    body.replaceChildren(...nodes.filter(Boolean));
    $("#toast").hidden = true;
    parent.scrollTop = 0;
    parent.classList.toggle("home", !!$(".welcome", body));
    if (document.body.dataset.ready) body.focus({ preventScroll: true });
  };
  async function status() {
    try {
      const host = await call("aiHost");
      ready = !!(host.available && host.running);
      $("span", connection).textContent = ready
        ? "Illustrator 실행 중"
        : host.available
          ? "Illustrator 실행 대기"
          : "Illustrator 연결 대기";
      connection.classList.toggle("green", ready);
      connection.title = ready
        ? "프로그램 실행 감지 · 선택 읽기로 연결 확인"
        : "Illustrator를 연 뒤 다시 확인하세요";
    } catch (err) {
      ready = false;
      $("span", connection).textContent = "연결 확인";
      connection.title = err.known ? err.message : "연결 확인이 필요합니다.";
    }
  }
  function pinState(ok) {
    pin.setAttribute("aria-pressed", String(ok));
    pin.classList.toggle("pin-on", ok);
    pin.title = ok ? "창 고정 해제" : "다른 창 위에 고정";
    pin.setAttribute("aria-label", pin.title);
  }
  async function expand(tab) {
    await call("layout", { compact: false });
    pinState(false);
    document.body.classList.remove("compact");
    await nav(tab);
  }
  async function show() {
    await call("layout", { compact: true });
    document.body.classList.add("compact");
    if (!body.firstChild) home();
  }
  async function clear() {
    selection = null;
    try {
      await call("aiClear");
    } finally {
      home();
    }
  }
  function home() {
    selection = null;
    const example = el(
      "div",
      "mini-stage",
      el(
        "div",
        "mini-proof",
        pic("../examples/dental/v002/preview-400.png", "서울바른치과 예제의 상호 선택 모습"),
        el("div", "bounding", ...[1, 2, 3, 4].map(() => el("i"))),
        el("div", "pointer", icon("cursor"))
      )
    );
    showBody(
      block(
        "welcome",
        example,
        el("h2", "", "선택한 항목 수정"),
        text("저장한 AI 파일을 열고 선택 도구(V)로", el("br"), "문자나 로고를 1~4개 선택하세요."),
        make("readSelection", "선택한 항목 읽기", () => pick(false), "button primary large", "cursor"),
        make("practice", "예제로 연습하기", () => pick(true), "quiet", "play")
      ),
      row(icon("lock"), note("시험판 · 원본을 보호하고 복사본만 수정합니다."))
    );
  }
  function help() {
    const d = modal("간판공방 사용 방법", "medium");
    const mac = document.body.classList.contains("mac");
    const mod = mac ? "⌘" : "Ctrl + ";
    const key = (k, label) => between(text(label), el("kbd", "", mod + k));
    d.body.append(
      el("h3", "", "Illustrator에서 선택하고 수정하기"),
      lead("1", "저장한 AI 파일 열기", "시험 중인 기능입니다. 고객 정보가 없는 테스트 사본으로 먼저 확인하세요."),
      lead(
        "2",
        "선택 도구(V)로 1~4개 선택",
        "가로 한 줄 문자, 도형 또는 단순한 벡터 그룹을 선택합니다. 문자 입력 중이면 Esc를 누르세요."
      ),
      lead(
        "3",
        "도우미에서 ‘선택한 항목 읽기’ 클릭",
        "문자나 로고를 눌러 수치를 바꾸거나 ‘A를 5% 키워 줘’처럼 요청하세요. 이동은 작업 문서의 mm 기준입니다."
      ),
      lead(
        "4",
        "변경안 확인 후 복사본에 적용",
        "Illustrator의 확인창에서 승인하면 새 복사본과 PNG가 만들어집니다. 원본 파일은 그대로 남습니다."
      ),
      el(
        "div",
        "callout",
        "Illustrator 없이도 ‘예제로 연습하기’를 쓸 수 있습니다. 연습 결과는 저장되지 않습니다."
      ),
      el("h3", "", "새 간판과 자료실"),
      text(
        "시안 만들기에서 상호명, 크기와 색을 입력하세요. ‘시안 만들기’를 누르면 초안과 수정안이 작업 기록에 함께 남습니다."
      ),
      note(
        "자료실에서 폴더를 등록하고 업종과 상호 위치를 검토하세요. 분석을 허용한 같은 업종의 독립 자료 5개부터 디자인 스킬에서 규칙을 시험할 수 있습니다."
      ),
      el("h3", "", "단축키"),
      el(
        "div",
        "key-list",
        key("1 ~ 4", "작업 화면 전환"),
        key(mac ? "⇧0" : "Shift + 0", "Illustrator 도우미"),
        key("F", "자료실에서 찾기"),
        key("S", "시안 만들기"),
        key(",", "AI 연결"),
        key(mac ? "↩" : "Enter", "입력한 수정 요청 확인")
      )
    );
    d.foot.append(
      btn(
        "그림으로 따라 하기",
        async () => {
          d.close();
          await call("manual");
        },
        "button",
        "external"
      ),
      btn("완료", d.close, "button primary")
    );
    d.show();
  }
  async function pick(practice) {
    selection = null;
    home();
    const picked = await wait(
      practice ? "연습용 간판을 준비하고 있어요" : "Illustrator에서 선택을 확인하고 있어요",
      () => call("aiSelection", { practice })
    );
    if (picked.cancelled) return;
    selection = picked;
    if (!practice) await status();
    edit();
  }
  function edit(preset = "") {
    if (!selection) return home();
    const s = selection.details;
    const input = el("textarea", "command");
    input.id = "directive";
    input.rows = 2;
    input.maxLength = 400;
    input.setAttribute("aria-label", "선택한 항목의 수정 요청");
    input.placeholder = "예) A를 오른쪽 2mm 옮겨 줘.";
    input.value = preset;
    const head = between(
      el("h2", "file-title", s.name),
      selection.practice ? marker("연습", "warm") : marker("읽기 완료", "success")
    );
    const objects = el("div", "panel-objects");
    for (const i of s.items) {
      const detail = [
        i.font ? rounded(i.fontSize) + " pt · 자간 " + i.tracking : "벡터",
        mm(i.bounds.width) + " × " + mm(i.bounds.height) + " mm",
      ];
      const row = btn("", () => manual(i), "obj");
      row.append(
        el("span", "key", i.key),
        el("div", "", el("strong", "", title(i)), note(detail.join("   ·   "))),
        icon("sliders")
      );
      objects.append(row);
    }
    const top = block(
      "contents",
      head,
      note("아트보드 " + s.artboard + "   ·   " + mm(s.widthPt) + " × " + mm(s.heightPt) + " mm   ·   " + s.mode),
      selection.image ? pic(selection.image, "선택 전 연습 시안", "strip") : null,
      objects,
      between(
        btn("다시 읽기", () => pick(selection.practice), "quiet", "refresh"),
        s.items.some((i) => i.role === "text") ? btn("참고 자료와 스킬", inspire, "link", "layers") : null
      )
    );
    const set = (value) => {
      input.value = value;
      input.focus();
    };
    const list = el("div", "suggestions");
    if (selection.practice) list.append(make("sampleRequest", "세 항목 한꺼번에", () => set(sample), "quick"));
    const t = s.items.find((i) => i.role === "text") ?? s.items[0];
    const v = s.items.find((i) => i.role === "vector") ?? t;
    list.append(
      btn(t.key + " 5% 크게", () => set(t.key + "를 5% 키워 줘"), "quick"),
      btn(v.key + " 10% 작게", () => set(v.key + "를 10% 줄여 줘"), "quick")
    );
    const local = () => (input.value.trim() ? propose({ prompt: input.value }, input.value) : input.focus());
    const model = async () => {
      if (!ai.connected()) return ai.open();
      if (!input.value.trim()) return input.focus();
      const ticket = selection.selection;
      await ai.request("aiPrompt", { selection: ticket, prompt: input.value }, (result) => {
        if (selection?.selection !== ticket) return;
        return propose({ edits: result.edits }, input.value);
      });
    };
    input.onkeydown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && !e.isComposing) void action(local);
    };
    showBody(
      btn("처음으로", clear, "quiet return-home", "back"),
      top,
      block(
        "prompt-card",
        el("h3", "", "어떻게 바꿀까요?"),
        list,
        input,
        row(
          make("aiInterpret", "AI 해석", model, "button", "spark"),
          make("localRequest", "변경안 보기", local, "button primary", "arrow")
        )
      ),
      note("이동은 문서의 mm 기준입니다. 변경안은 이 컴퓨터에서 만듭니다. AI 해석은 보내기 전에 확인합니다.")
    );
  }
  function manual(i) {
    const sheet = modal(i.key + " · 수치로 조절", "small");
    const field = (label, name, start, min, max, step = 1) => {
      const node = el("input");
      node.type = "number";
      node.min = min;
      node.max = max;
      node.step = step;
      node.name = name;
      node.value = start;
      node.required = true;
      return { node, label: el("label", "small-field", label, node) };
    };
    const scale = field("크기 (%)", "scale", 100, 75, 125);
    const tracking = field("자간 변화", "tracking", 0, -100, 100);
    const right = field("가로 이동 (mm)", "dx", 0, -500, 500, 0.01);
    const down = field("세로 이동 (mm)", "dy", 0, -500, 500, 0.01);
    const wrap = el(
      "div",
      "mini-grid",
      scale.label,
      i.role !== "vector" ? tracking.label : null,
      right.label,
      down.label
    );
    const align = choice(
      {
        "": "현재 중심에서 이동",
        centerX: "아트보드 가로 중앙",
        centerY: "아트보드 세로 중앙",
        center: "아트보드 정중앙",
      },
      "",
      "정렬",
      (key) => {
        right.node.disabled = down.node.disabled = !!key;
        if (key) right.node.value = down.node.value = 0;
      }
    );
    sheet.body.append(
      el(
        "div",
        "",
        text(title(i)),
        note(
          [i.layer, i.font, i.fontSize ? rounded(i.fontSize) + " pt · 자간 " + i.tracking : ""]
            .filter(Boolean)
            .join(" · ")
        )
      ),
      wrap,
      align,
      note("양수는 오른쪽 또는 아래로, 음수는 왼쪽 또는 위로 이동합니다. 크기 100%는 그대로 유지합니다.")
    );
    const change = el("input");
    change.type = "text";
    change.maxLength = 60;
    change.placeholder = "새 문구를 정확하게 입력하세요";
    if (i.role !== "vector")
      sheet.body.append(el("label", "small-field", "새 문구 (그대로 두려면 비워 두세요)", change));
    sheet.foot.append(
      btn("취소", sheet.close),
      btn(
        "변경안 보기",
        async () => {
          if ([...wrap.querySelectorAll("input")].some((item) => !item.reportValidity())) return;
          const entry = { key: i.key, scale: scale.node.valueAsNumber };
          for (const [key, n] of Object.entries({ dxMm: right, dyMm: down, tracking }))
            if (n.node.valueAsNumber) entry[key] = n.node.valueAsNumber;
          if (align.value) entry.align = align.value;
          if (change.value.trim() && change.value.trim() !== i.label) entry.replace = change.value.trim();
          await propose({ edits: [entry] });
          sheet.close();
        },
        "button primary",
        "arrow"
      )
    );
    sheet.show();
  }
  async function inspire() {
    const d = modal("상호 크기 참고하기", "small"),
      s = selection.details;
    const names = Object.fromEntries(
      s.items.filter((i) => i.role === "text").map((i) => [i.key, i.key + " · " + title(i)])
    );
    let number = 0;
    const key = choice(names, Object.keys(names)[0], "대상 문자", load);
    const category = choice(
      { "": "업종 선택", ...categories },
      selection.category === "unknown" ? "" : selection.category,
      "업종 선택",
      load
    );
    const contents = el("div", "suggested-list");
    async function load() {
      const request = ++number;
      if (!category.value) {
        contents.replaceChildren(note("업종을 선택하면 해당 그룹에서 비슷한 가로세로비를 찾습니다."));
        return;
      }
      const context = { key: key.value, category: category.value };
      const items = await call("aiSources", { selection: selection.selection, context });
      if (number !== request) return;
      contents.replaceChildren(note("선택 문자 폭 " + pct(items.width) + "  ·  높이 " + pct(items.height)));
      for (const item of [...items.skills, ...items.refs]) {
        const suggestion = btn(
          item.scale === 100 ? "현재 크기와 비슷함" : "크기 " + item.scale + "% 제안",
          async () => {
            await propose({ reference: { ...context, id: item.id } });
            d.close();
          },
          "button"
        );
        suggestion.disabled = item.scale === 100;
        contents.append(
          el(
            "div",
            "inspire-item",
            between(el("b", "", item.name), marker(item.image ? "사례" : "승인된 스킬", "success")),
            item.image ? pic(item.image, "참고 간판", "strip") : note("검토한 자료 " + item.examples + "건"),
            note(
              [item.width ? "폭 " + pct(item.width) : "", item.height ? "높이 " + pct(item.height) : ""]
                .filter(Boolean)
                .join(" · ")
            ),
            suggestion
          )
        );
      }
      if (!items.skills.length && !items.refs.length)
        contents.append(
          text(
            selection.practice
              ? "자료실에서 연습 자료를 불러온 다음 사용하세요."
              : "조건에 맞는 확인 자료가 없어요. 자료실에서 업종과 상호 영역을 먼저 확인해 주세요."
          )
        );
    }
    d.body.append(
      note(selection.practice ? "연습 자료 안에서만 찾습니다." : "확인한 내 자료와 승인한 스킬에서 찾습니다."),
      key,
      category,
      contents,
      note("화면에 보이는 문자 영역의 비율을 바탕으로 75~125% 사이에서 제안합니다. 로고, 글꼴과 색은 유지합니다.")
    );
    d.foot.append(
      btn(
        "자료실 열기",
        async () => {
          d.close();
          await expand("library");
        },
        "button",
        "library"
      ),
      btn("닫기", d.close, "button ink")
    );
    await load();
    d.show();
  }
  async function propose(args, preset = "") {
    const plan = await wait("선택한 항목과 수정 범위를 확인하고 있어요", () =>
      call("aiPlan", { selection: selection.selection, ...args })
    );
    preview(plan, preset);
  }
  function preview(plan, preset) {
    const isNew = plan.operation === "create";
    const bottom = el(
      "div",
      "review-actions",
      btn(
        isNew ? "시안으로 돌아가기" : "수정하기",
        async () => {
          if (isNew) {
            await clear();
            await expand("editor");
          } else edit(preset);
        },
        "button"
      ),
      make(
        "panelApply",
        plan.practice ? "연습 적용" : isNew ? "Illustrator로 보내기" : "복사본에 적용",
        () => commit(plan),
        "button primary",
        "arrow"
      )
    );
    const details = el("div", "change-list");
    for (const line of plan.actions) {
      const target = selection?.details.items.find((i) => i.key === line[0]);
      details.append(el("div", "change-line", target ? el("small", "", title(target)) : null, el("b", "", line)));
    }
    const review = block(
      "review",
      between(
        el("h2", "", isNew ? "새 도면 확인" : "변경할 항목"),
        marker(plan.practice ? "연습" : "확인 전", plan.practice ? "warm" : "")
      ),
      plan.reference ? note("참고   " + plan.reference) : null,
      selection?.image ? capture(selection.image, "원래 시안") : null,
      plan.image ? capture(plan.image, isNew ? "로컬 미리보기" : "변경 후 · 연습용 렌더링") : null,
      details,
      note(
        plan.practice
          ? "연습 결과는 이 창에서만 보입니다."
          : isNew
            ? "작업 중인 다른 문서와 분리된 새 파일을 만듭니다."
            : "현재 문서는 그대로 둡니다. 선택이 바뀌면 중단합니다."
      ),
      bottom
    );
    showBody(
      review,
      plan.practice
        ? null
        : block(
            "explain",
            row(icon("info"), el("b", "", "Illustrator에서 한 번 더 확인해 주세요.")),
            note("확인창에서 승인한 뒤에만 새 파일과 PNG가 생깁니다. 85초 안에 확인해 주세요.")
          ),
      !plan.practice && !ready
        ? note("Illustrator가 감지되지 않았습니다. 프로그램을 연 뒤 다시 연결하세요.")
        : null
    );
  }
  async function commit(plan) {
    let result;
    try {
      result = await wait(plan.practice ? "연습 적용 중" : "Illustrator의 확인창을 확인해 주세요", () =>
        call("aiApply", { ticket: plan.ticket })
      );
    } catch (error) {
      home();
      throw error;
    }
    selection = null;
    if (result.cancelled) {
      home();
      notice("적용을 취소했습니다.");
      return;
    }
    const practice = result.practice;
    const images = result.images.map((image, j) =>
      capture(image, result.images.length === 1 ? "새 도면" : j ? "수정 후" : "수정 전")
    );
    const add = btn(
      "자료실에 보관",
      async () => {
        if (
          !(await ask(
            "미리보기를 자료실에 넣을까요?",
            text("문구가 보이는 PNG 한 장을 이 컴퓨터에 저장합니다. 분류와 스킬 사용은 따로 확인할 수 있습니다."),
            "보관하기"
          ))
        )
          return;
        const saved = await wait("미리보기 분석 중", () => call("aiArchive", { id: result.folder }));
        add.disabled = true;
        notice(saved.added ? "자료실에 보관했습니다." : "이미 자료실에 있습니다.");
      },
      "button",
      "library"
    );
    showBody(
      block(
        "review",
        el("h2", "", practice ? "연습을 마쳤습니다" : "Illustrator에 열어 두었습니다"),
        note(
          practice
            ? "이 두 이미지는 연습 간판입니다. Illustrator 연결과 파일 저장은 하지 않았습니다."
            : result.file
        ),
        ...images,
        practice ? null : note("실제 문구·서체와 배치를 확인하세요. 제작 전 검토가 필요합니다."),
        practice
          ? null
          : row(
              ai.visual(result.folder, true, result.images.length > 1),
              btn("결과 폴더", () => call("aiResults", { id: result.folder }), "button", "folder"),
              add
            ),
        make(
          "moreEdits",
          practice ? "다시 연습하기" : "현재 선택 다시 읽기",
          () => pick(practice),
          "button primary large",
          "refresh"
        ),
        btn("처음으로", clear, "quiet", "back")
      )
    );
  }
  async function design(form, version) {
    const response = await wait("선택한 시안을 확인하고 있어요", () => call("aiPlan", { form, version }));
    selection = null;
    await show();
    preview(response, "");
  }
  async function start() {
    listen("#connection", async () => {
      await wait("Illustrator 실행 상태 확인 중", status);
      notice(ready ? "Illustrator가 실행 중입니다." : "Illustrator 설치·실행 상태를 확인해 주세요.");
    });
    listen("#float", async () => pinState(await call("pin", { on: pin.getAttribute("aria-pressed") !== "true" })));
    listen("#panel-design", () => expand("editor"));
    listen("#panel-library", () => expand("library"));
    listen("#panel-skills", () => expand("skills"));
    listen("#panel-history", () => expand("history"));
    listen("#results", () => call("aiResults"));
    listen("#panel-help", help);
    listen("#help", help);
    listen("#panel-ai", ai.open);
    listen("#panel-account", ai.open);
    await status();
    home();
  }
  return { show, start, design, expand, help };
}
