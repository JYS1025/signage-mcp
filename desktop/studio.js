import {
  $,
  $$,
  el,
  btn,
  pic,
  icon,
  swatch,
  modal,
  ask,
  call,
  action,
  wait,
  listen,
  notice,
  mm,
  row,
  note,
  text,
  between,
} from "./ui.js";
import { providers } from "./accounts.js";
import { sections } from "./pages.js";
import { companion } from "./companion.js";

const names = {
  category: "업종",
  businessName: "상호명",
  phone: "전화번호",
  productionWidthMm: "가로",
  productionHeightMm: "세로",
  background: "배경",
  primary: "글자색",
  accent: "포인트",
  namePercent: "상호 크기",
  logoPercent: "심볼 크기",
  tracking: "글자 간격",
};
const sector = { dental_clinic: "치과", academy: "학원", hospital: "병원", shop: "매장" };
const presets = [
  ["남색과 청록", "#112F54", "#009D99", "#FFFFFF"],
  ["감귤과 먹색", "#343461", "#C0591E", "#FFF9EF"],
  ["청록과 초록", "#024B56", "#258966", "#FFFFFF"],
  ["아이보리와 연주황", "#FFF8DA", "#FFBC70", "#183F35"],
  ["자주와 산호", "#692F52", "#D06C64", "#FFF8F7"],
];
let current,
  view,
  base,
  version = "v002",
  dirty = false,
  far = false,
  revision = 0,
  debounce;
let active = "editor";
const sectionsByName = {
  editor: "시안 만들기",
  history: "작업 기록",
  library: "디자인 자료실",
  skills: "디자인 스킬",
};
function headline() {
  const heading = $("#workspace-title");
  heading.textContent =
    active === "editor" ? $("#businessName").value.trim() || "새 간판" : sectionsByName[active];
  heading.title = heading.textContent;
}
const art = $("#art"),
  single = $(".proof", art);
function form() {
  const result = { category: $("#brief input[name=category]:checked").value };
  for (const key of Object.keys(names).slice(1)) {
    const input = $("#" + key);
    result[key] = ["number", "range"].includes(input.type)
      ? input.valueAsNumber
      : input.value.trim().normalize("NFC");
    if (input.type === "color") result[key] = result[key].toUpperCase();
  }
  if (result.tracking === -1) result.tracking = null;
  return result;
}
function setFields(values) {
  for (const key of Object.keys(names)) {
    if (key === "category") $("#brief").elements.category.value = values.category;
    else $("#" + key).value = values[key] ?? (key === "tracking" ? -1 : "");
  }
  reflect();
}
function same(a, b) {
  return Object.keys(names).every((k) => a[k] === b[k]);
}
function reflect() {
  const data = form();
  for (const key of ["namePercent", "logoPercent", "tracking"])
    $("#" + key + "View").value = key === "tracking" ? (data[key] ?? "자동") : data[key] + "%";
  for (const [i, b] of $$("#palettes button").entries()) {
    const [_, primary, accent, background] = presets[i];
    const chosen = primary === data.primary && accent === data.accent && background === data.background;
    b.classList.toggle("selected", chosen);
    b.setAttribute("aria-pressed", chosen);
  }
}
function paint() {
  headline();
  const both = version === "compare";
  const status = $("#docStatus");
  status.textContent = dirty ? "편집 중" : current.id === "sample" ? "연습 시안" : "저장됨";
  status.className = "pill " + (dirty ? "warm" : current.id === "sample" ? "" : "success");
  $("#attach").disabled = dirty || both || !view;
  if ($("#attach").disabled) $("#attach").checked = false;
  $("#checks").disabled = !view;
  $("#expand").disabled = !view;
  $("#far").classList.toggle("selected", far);
  $("#far").setAttribute("aria-pressed", far);
  for (const b of $$("[data-version]")) {
    const selected = b.dataset.version === version;
    b.classList.toggle("selected", selected);
    b.setAttribute("aria-pressed", selected);
  }
  $("#checks span").textContent = view ? (dirty ? "미저장 미리보기" : "로컬 검토용") : "입력 확인";
  art.classList.toggle("compare", both);
  art.classList.toggle("far", far);
  $("#scale").textContent = view ? "작업 축척 1/" + view.scale : "";
  if (!view) return;
  art.style.setProperty("--ratio", String(view.form.productionWidthMm / view.form.productionHeightMm));
  if (both) {
    art.replaceChildren(
      ...["v001", "v002"].map((v, i) =>
        el(
          "div",
          "duo",
          el("span", "duo-label", i ? "수정안" : "초안"),
          el("div", "sign-board", pic(view[v].image))
        )
      )
    );
  } else {
    art.replaceChildren(single);
    $("#sign").src = view[version].image;
    $("#sign").alt = view.form.businessName + " " + (version === "v001" ? "초안" : "수정안");
    $("#width").textContent = mm(view.form.productionWidthMm);
    $("#height").textContent = mm(view.form.productionHeightMm);
  }
}
function afterEdit(immediate = false) {
  clearTimeout(debounce);
  const request = ++revision;
  const draft = form();
  reflect();
  dirty = !same(draft, current.form);
  if (!dirty) {
    view = current;
    paint();
    return;
  }
  version = "v002";
  $("#attach").checked = false;
  $("#attach").disabled = true;
  $("#docStatus").textContent = "편집 중";
  const update = async () => {
    try {
      if (!draft.businessName)
        throw Object.assign(new Error("간판 정보에서 상호명을 입력해 주세요."), { known: true });
      const candidate = await call("preview", { form: draft });
      if (request !== revision) return;
      view = candidate;
    } catch (e) {
      if (request !== revision) return;
      view = null;
      art.replaceChildren(
        el("div", "missing", icon("pen"), el("p", "", e.known ? e.message : "입력을 다시 확인해 주세요."))
      );
    }
    paint();
  };
  if (immediate) return update();
  debounce = setTimeout(update, 180);
}
function place(doc, pick = "v002") {
  clearTimeout(debounce);
  revision++;
  dirty = false;
  current = doc;
  view = doc;
  version = pick;
  far = false;
  setFields(doc.form);
  $("#attach").checked = false;
  paint();
}
async function generate() {
  const input = form();
  const doc = await wait("두 시안을 만들고 문구와 배치를 확인하고 있어요", () =>
    call("generate", { form: input })
  );
  place(doc, version);
  notice("초안과 수정안을 작업 기록에 저장했어요.");
  return doc;
}
async function proceed() {
  if (dirty)
    return ask(
      "입력한 내용을 바꿀까요?",
      text("아직 저장하지 않은 수정이 있어요. 유지하려면 먼저 시안 만들기를 눌러 주세요."),
      "바꾸기"
    );
  return true;
}
async function save(kind, v) {
  if (dirty) await generate();
  if (version === "compare" && !v && kind === "png") {
    const d = modal("저장할 시안 선택", "small");
    for (const [key, label] of [
      ["v001", "초안"],
      ["v002", "수정안"],
    ]) {
      const b = btn(
        "",
        async () => {
          d.close();
          await save("png", key);
        },
        "choice-image"
      );
      b.append(el("strong", "", label), pic(current[key].image, label));
      d.body.append(b);
    }
    d.show();
    return;
  }
  if (await call("save", { id: current.id, version: v || (version === "compare" ? "v002" : version), kind }))
    notice(kind === "png" ? "가로 2,400픽셀 PNG를 저장했어요." : "Illustrator 시험용 ZIP을 저장했어요.");
}
function details() {
  if (!view) return;
  const d = modal("시안 검토", "medium");
  d.body.append(
    text(
      view.form.businessName + " · " + mm(view.form.productionWidthMm) + " × " + mm(view.form.productionHeightMm)
    ),
    note("로컬 글꼴로 그린 시안입니다. 실제 글꼴, 색상과 출력 규격은 제작 전에 확인하세요.")
  );
  if (!dirty && current.lineage) {
    for (const item of current.lineage.used) {
      const source = item.source;
      const name =
        source.kind === "skill"
          ? "디자인 스킬 " + source.id.slice(0, 8)
          : source.kind === "reference"
            ? source.item.startsWith("demo-")
              ? "연습 자료"
              : "내 자료"
            : { chatgpt: "ChatGPT", openai: "OpenAI API", claude: "Claude", gemini: "Gemini" }[source.service] +
              " · " +
              ({ mcp: "도구 연결", copy: "직접 전달" }[source.model] || source.model);
      d.body.append(note(name + "에서 반영한 항목 · " + item.fields.map((k) => names[k]).join(", ")));
    }
    if (current.lineage.parent)
      d.foot.append(
        btn(
          "이전 작업과 비교",
          async () => {
            const result = await call("compare", { id: current.id });
            const pair = modal("저장한 두 작업 비교", "wide");
            const caption = (label, b) =>
              note(
                label + " · " + b.businessName + " · " + mm(b.productionWidthMm) + " × " + mm(b.productionHeightMm)
              );
            const changed = Object.keys(names).filter((k) => result.form[k] !== current.form[k]);
            pair.body.append(
              el(
                "div",
                "diff-pair",
                caption("이전 수정안", result.form),
                pic(result.before),
                caption("현재 수정안", current.form),
                pic(result.after)
              ),
              note(
                changed.length
                  ? "달라진 항목 · " + changed.map((k) => names[k]).join(", ")
                  : "두 작업의 설정이 같습니다."
              )
            );
            pair.foot.append(
              btn("이전 작업 열기", async () => {
                const old = await call("load", { id: result.id });
                pair.close();
                d.close();
                place(old);
                $("#prompt").value = "";
              }),
              btn("현재 작업 유지", pair.close, "button ink")
            );
            pair.show();
          },
          "button",
          "compare"
        )
      );
  }
  for (const [key, name] of [
    ["v001", "초안"],
    ["v002", "수정안"],
  ]) {
    const p = view[key],
      lines = el("div", "inspection");
    lines.append(
      between(
        row(
          el("strong", "", name),
          !dirty && current.selected === key ? el("span", "pill success", "자동 검토 추천") : null
        ),
        note("자간 " + p.tracking)
      ),
      pic(p.image, name)
    );
    if (p.issues) {
      lines.append(
        between(
          note("글자 대비 " + p.contrast.toFixed(1) + " 대 1"),
          note("160px 축소 시 상호 높이 " + p.thumbnailNamePx + "px")
        )
      );
      for (const issue of p.issues) lines.append(note(issue));
    }
    d.body.append(lines);
  }
  d.body.append(
    note("추천은 여백·글자 비율·축소 크기 검사 결과입니다. 미감이나 제작 적합성을 보증하지 않습니다.")
  );
  if (!dirty) d.foot.append(ai.visual(current.id, false));
  if (!dirty && current.id !== "sample")
    d.foot.append(btn("작업 폴더", () => call("folder", { id: current.id }), "button", "folder"));
  d.foot.append(btn("확인", d.close, "button ink"));
  d.show();
}
async function illustrator() {
  if (dirty) await generate();
  const d = modal("Illustrator에서 작업하기", "medium");
  const pick = version === "compare" ? current.selected : version;
  d.body.append(
    text((pick === "v001" ? "초안" : "수정안") + "을 Illustrator의 새 문서로 열어 계속 편집할 수 있습니다."),
    pic(current[pick].image, "선택한 시안", "dialog-image"),
    btn(
      "새 문서로 보내기",
      async () => {
        d.close();
        await panel.design(current.form, pick);
      },
      "button primary large",
      "external"
    ),
    note(
      "Illustrator 안에서 확인한 뒤 새 AI 파일과 PNG를 저장합니다. 열려 있던 문서는 닫지 않습니다. 시험 단계이므로 먼저 합성 예제를 사용하세요."
    ),
    el("h3", "", "격리된 환경에서 두 버전 시험"),
    el(
      "div",
      "callout warm",
      "현재 시험 단계입니다. 고객 문서가 열려 있으면 실행하지 마세요. Pretendard ExtraBold 글꼴과 정식 Illustrator가 필요합니다."
    ),
    text("이 컴퓨터에서 시험"),
    note(
      "문서가 없는 Illustrator를 열어 둔 상태에서 시작하세요. 초안과 수정안의 편집본을 새 폴더에 저장하고, 수정안은 아웃라인 복사본도 만듭니다."
    ),
    text("다른 컴퓨터에서 시험"),
    note("ZIP에 시안 두 개, 실행 스크립트, 글꼴, 안내서가 들어갑니다. 파일을 풀고 START-KO.txt를 확인하세요.")
  );
  d.foot.append(
    btn(
      "시험용 ZIP 저장",
      async () => {
        d.close();
        await save("zip");
      },
      "button",
      "download"
    ),
    btn(
      "이 컴퓨터에서 시험",
      async () => {
        const ok = await wait("Illustrator 확인 중 · 다른 문서를 열지 마세요", () =>
          call("illustrate", { id: current.id })
        );
        if (ok) {
          d.close();
          notice("저장 결과를 검토해 주세요.");
        }
      },
      "button"
    )
  );
  d.show();
}
function value(k, v) {
  if (k === "category") return sector[v];
  if (k === "tracking" && v === null) return "자동";
  if (!v && v !== 0) return "없음";
  if (k.endsWith("Mm")) return mm(v);
  if (k.endsWith("Percent")) return v + "%";
  if (["primary", "background", "accent"].includes(k)) return row(swatch(v), v);
  return String(v);
}
async function proposal(result, title = "제안 확인") {
  const d = modal(title, "medium"),
    before = form();
  if (result.summary) d.body.append(text(result.summary));
  if (result.before && result.after) {
    d.body.append(
      el("div", "diff-pair", note("현재 시안"), pic(result.before), note("제안 시안"), pic(result.after))
    );
  }
  if (result.trace) d.body.append(el("div", "callout", ...result.trace.map((t) => note(t))));
  if (result.guidance?.length) d.body.append(note("함께 볼 항목 · " + result.guidance.join(" / ")));
  if (result.changed.length) {
    const changes = el("div", "changes");
    for (const key of result.changed)
      changes.append(
        el(
          "div",
          "diff",
          el("strong", "", names[key]),
          el("span", "", value(key, before[key])),
          icon("arrow"),
          el("span", "", value(key, result.next[key]))
        )
      );
    d.body.append(changes, note("입력에 반영한 뒤 시안 만들기를 누르면 새 작업으로 저장됩니다."));
    d.foot.append(
      btn("취소", d.close),
      btn(
        "입력에 반영",
        async () => {
          const input = await call("accept", { id: result.offer });
          d.close();
          setFields(input);
          await afterEdit(true);
          await nav("editor");
          notice("제안을 반영했어요. 문구와 규격을 확인해 주세요.");
        },
        "button primary",
        "ok"
      )
    );
  } else {
    d.body.append(note("바뀌는 항목이 없습니다."));
    d.foot.append(btn("확인", d.close, "button ink"));
  }
  d.show();
}
async function nav(tab, opts) {
  $("#toast").hidden = true;
  active = tab;
  document.body.dataset.section = tab;
  $("#workspace-actions").replaceChildren();
  headline();
  if (document.body.dataset.ready) $("#workspace-title").focus({ preventScroll: true });
  for (const b of $$("[data-tab]")) {
    b.classList.toggle("selected", b.dataset.tab === tab);
    b.setAttribute("aria-current", b.dataset.tab === tab ? "page" : "false");
  }
  $("#page").hidden = tab === "editor";
  $("#editor").hidden = tab !== "editor";
  if (tab === "editor") return;
  $("#page").replaceChildren(el("p", "muted", "불러오는 중…"));
  $("#page").scrollTop = 0;
  try {
    await pages.open(tab, opts);
  } catch (err) {
    if (active === tab)
      $("#page").replaceChildren(
        el("p", "muted", "자료를 불러오지 못했어요."),
        btn("시안으로 돌아가기", () => nav("editor"), "button")
      );
    throw err;
  }
}
const ai = providers();
const panel = companion(ai, nav);
const pages = sections({
  nav,
  form,
  proposal,
  ai,
  active: () => active,
  load: async (id) => {
    if (!(await proceed())) return;
    place(await call("load", { id }));
    $("#prompt").value = "";
    await nav("editor");
  },
});
function togglePane(name, selector, hide = !document.body.classList.contains(name)) {
  document.body.classList.toggle(name, hide);
  $(selector).setAttribute("aria-expanded", String(!hide));
}
async function command(key) {
  if (document.querySelector("dialog[open]")) return;
  const compact = document.body.classList.contains("compact");
  if (key === "help") return panel.help();
  if (key === "account") return ai.open();
  if (key === "panel") return compact ? $("#connection").focus() : panel.show();
  const open = (t) => (compact ? panel.expand(t) : nav(t));
  if (Object.hasOwn(sectionsByName, key)) return open(key);
  if (key === "find") {
    if (compact || active !== "library") await open("library");
    const search = $("#find-reference");
    if (search) {
      search.focus();
      search.select();
    } else notice("자료를 등록하면 검색할 수 있습니다.");
    return;
  }
  if (key === "new") {
    if (compact || active !== "editor") await open("editor");
    $("#reset").click();
    return;
  }
  if (compact) return;
  if (key === "sidebar") return togglePane("no-sidebar", "#toggle-nav");
  if (active !== "editor") return;
  if (key === "inspector") return togglePane("hide-inspector", "#toggle-properties");
  if (key === "save") return generate();
  if (key === "export") return save("png");
}
async function init() {
  const start = await call("start");
  document.body.classList.toggle("mac", start.mac);
  if (!start.mac) $("#local-caption").lastChild.textContent = "이 컴퓨터에 새 작업으로 저장됩니다";
  ai.set(start.state);
  listen("#toggle-nav", () => command("sidebar"));
  listen("#toggle-properties", () => command("inspector"));
  listen("#quick-return", () => command("panel"));
  window.atelier.onMenu((key) => void action(() => command(key)));
  $("#prompt").onkeydown = (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && !e.isComposing && !e.repeat) {
      e.preventDefault();
      $("#ask").click();
    }
  };
  for (const [selector, key] of Object.entries({
    "#toggle-nav": "⌥S",
    "#toggle-properties": "⌥I",
    "#companionReturn": "⇧0",
    "#quick-return": "⇧0",
    "#reset": "N",
    "#account": ",",
    "#panel-account": ",",
    "#save": "⇧S",
    "#generate": "S",
    "#ask": "↩",
  })) {
    const node = $(selector);
    const cmd = start.mac ? "⌘" + key : key.replace("⌥", "Alt + ").replace("⇧", "Shift + ").replace("↩", "Enter");
    node.title = (node.title || node.textContent.trim()) + "  (" + (start.mac ? cmd : "Ctrl + " + cmd) + ")";
  }
  base = start.doc;
  for (const [label, primary, accent, background] of presets) {
    const b = btn(
      "",
      () => {
        setFields({ ...form(), primary, accent, background });
        afterEdit();
      },
      "palette"
    );
    b.append(swatch(primary), swatch(accent), swatch(background));
    b.title = label;
    b.setAttribute("aria-label", label);
    $("#palettes").append(b);
  }
  place(base);
  $("#brief").onsubmit = (e) => {
    e.preventDefault();
    void action(generate);
  };
  $("#brief").oninput = (e) => {
    if (e.isComposing) return;
    if (e.target.name === "category") {
      const map = {
        dental_clinic: "서울바른치과",
        academy: "바른수학학원",
        hospital: "한마음병원",
        shop: "초록문구",
      };
      const v = form();
      if (current.id === "sample" && Object.values(map).includes(v.businessName)) {
        const [, primary, accent, background] = presets[Object.keys(map).indexOf(v.category)];
        setFields({ ...v, businessName: map[v.category], primary, accent, background });
      }
    }
    afterEdit();
  };
  $("#businessName").oncompositionend = () => afterEdit();
  $("#phone").onblur = () => {
    const input = $("#phone");
    if (!/^0[\d ]{8,12}$/.test(input.value)) return;
    const digits = input.value.replaceAll(" ", "");
    const prefix = digits.startsWith("02") ? 2 : 3;
    if (digits.length - prefix < 7 || digits.length - prefix > 8) return;
    input.value = [digits.slice(0, prefix), digits.slice(prefix, -4), digits.slice(-4)].join("-");
    afterEdit();
  };
  $("#fine").ontoggle = () => {
    if ($("#fine").open) $("#fine").scrollIntoView({ block: "nearest" });
  };
  for (const b of $$("[data-tab]")) b.onclick = () => action(() => nav(b.dataset.tab));
  for (const b of $$("[data-version]"))
    b.onclick = () => {
      version = b.dataset.version;
      $("#attach").checked = false;
      paint();
    };
  listen("#far", () => {
    far = !far;
    paint();
  });
  listen("#reference", async () => {
    const input = form();
    if (!view || !same(view.form, input)) await call("preview", { form: input });
    return nav("library", { similar: input });
  });
  listen("#reset", async () => {
    if (!(await proceed())) return;
    place(await call("load", { id: "sample" }));
    togglePane("hide-inspector", "#toggle-properties", false);
    $("#businessName").value = "";
    $("#prompt").value = "";
    await afterEdit(true);
    $("#businessName").focus();
  });
  listen("#checks", details);
  listen("#generate", generate);
  listen("#save", () => save("png"));
  listen("#illustrator", illustrator);
  listen("#expand", () => {
    if (!view) return;
    const d = modal("크게 보기", "full");
    for (const v of version === "compare" ? ["v001", "v002"] : [version])
      d.body.append(note(v === "v001" ? "초안" : "수정안"), pic(view[v].image));
    d.show();
  });
  listen("#account", ai.open);
  listen("#companionReturn", panel.show);
  listen("#service", ai.open);
  listen("#usage", () => call("link", { name: "usage" }));
  listen("#ask", async () => {
    if (!ai.connected()) return ai.open();
    const prompt = $("#prompt").value.trim();
    if (!prompt) {
      $("#prompt").focus();
      notice("원하는 수정 내용을 적어 주세요.");
      return;
    }
    const attach = $("#attach").checked;
    if (attach && (!same(current.form, form()) || version === "compare")) {
      notice("저장한 시안 한 장을 선택해 주세요.");
      return;
    }
    await ai.request(
      "prepare",
      { form: form(), prompt, ...(attach ? { image: { id: current.id, version } } : {}) },
      (result) => {
        $("#attach").checked = false;
        return proposal(result, "AI 제안 검토");
      }
    );
  });
  await panel.start();
  document.body.dataset.ready = "true";
}
void action(init);
