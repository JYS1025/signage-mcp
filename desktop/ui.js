export const $ = (s, base = document) => base.querySelector(s);
export const $$ = (s, base = document) => Array.from(base.querySelectorAll(s));
const icons = {
  copy: "M9 8h10a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2M15 5V4a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2",
  new: "M12 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-7M8 16l1-4 9-9a1.5 1.5 0 0 1 2 0l1 1a1.5 1.5 0 0 1 0 2l-9 9-4 1zM16 5l3 3",
  settings:
    "M10 2h4l.7 2.6 2.2 1.3 2.6-.7 2 3.4-2 2v2.8l2 2-2 3.4-2.6-.7-2.2 1.3L14 22h-4l-.7-2.6-2.2-1.3-2.6.7-2-3.4 2-2v-2.8l-2-2 2-3.4 2.6.7 2.2-1.3zM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0",
  sidebar: "M5 4h14q3 0 3 3v10q0 3-3 3H5q-3 0-3-3V7q0-3 3-3zM9 4v16M5 9h1M5 12h1M5 15h1",
  inspector: "M5 4h14q3 0 3 3v10q0 3-3 3H5q-3 0-3-3V7q0-3 3-3zM15 4v16M18 9h1M18 12h1M18 15h1",
  up: "M12 20V4m-7 7 7-7 7 7",
  play: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M10 8l6 4-6 4z",
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 2.8c-.8.3-1 1-1 2M12 17v.1",
  pin: "M14 3l7 7-3 1-4 5-1 4-9-9 4-1 5-4zM8.5 15.5 3 21",
  cursor: "M4 3l15 9-7 1-3 7z M13 14l5 6",
  type: "M4 7V4h16v3M12 4v16M8 20h8",
  move: "M12 2v20M2 12h20m-7-7l-3-3-3 3M5 9l-3 3 3 3m14-6 3 3-3 3M9 19l3 3 3-3",
  pen: "M14 5l5 5M4 20l5-1L21 7l-5-5L4 14l-1 7z M12 21h9",
  library: "M4 5h16v15H4zM2 8H1V3h16M7 16l4-4 3 3 2-2 4 4M15.8 9h.2v.2h-.2z",
  layers: "M2 7l10-5 10 5-10 5L2 7zM2 12l10 5 10-5M2 17l10 5 10-5",
  clock: "M3 11a9 9 0 1 1 2.5 7M3 5v6h6M12 7v5l3 2",
  spark:
    "M11 3c.7 5.6 2.6 7.3 8 8-5.4.8-7.3 2.5-8 9-.9-6.5-2.4-8.2-9-9 6.6-.7 8.1-2.4 9-8zM19 2v5M16.5 4.5h5M19 16v5M16.5 18.5h5",
  down: "M6 9l6 6 6-6",
  plus: "M5 12h14M12 5v14",
  close: "M6 6l12 12M6 18L18 6",
  ok: "M4 12l5 5L20 6",
  sliders: "M3 6h7M14 6h7M3 18h11M18 18h3M3 12h3M10 12h11M10 4v4M6 10v4M14 16v4",
  save: "M4 4h13l4 4v12H4zM8 4v6h8V4M8 20v-6h9v6",
  lock: "M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3",
  download: "M12 3v12M7 10l5 5 5-5M4 16v4h16v-4",
  arrow: "M4 12h16M13 5l7 7-7 7",
  compare: "M12 3v18M8 5H3v14h5M16 5h5v14h-5",
  eye: "M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12zM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0z",
  full: "M3 9V3h6M15 3h6v6M3 15v6h6M21 15v6h-6",
  check: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zm-13 0 3 3 5-6",
  folder: "M3 6h7l2 2h9v12H3zM3 12h18",
  right: "M9 5l7 7-7 7",
  info: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM12 11v6M12 7v.5",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0zm-2 5 6 6",
  external: "M13 4h7v7M20 4L10 14M10 5H4v15h15v-6",
  star: "M12 3l3 6 6 .9-4.5 4.4L18 21l-6-3-6 3 1.5-6.7L3 10l6-1z",
  refresh: "M4 12a8 8 0 0 1 14-5l2 3M20 4v6h-6M20 13a8 8 0 0 1-14 4l-2-3m0 6v-6h6",
  back: "M20 12H4m7 7-7-7 7-7",
  plusFolder: "M3 5h7l2 2h9v13H3zM12 10v7M8.5 13.5h7",
};
export function el(name, style = "", ...children) {
  const node = document.createElement(name);
  if (style) node.className = style;
  node.append(...children.filter((x) => x !== undefined && x !== null && x !== false));
  return node;
}
export function icon(name) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "icon");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", icons[name] || icons.info);
  svg.append(path);
  return svg;
}
for (const node of $$("[data-icon]")) node.replaceWith(icon(node.dataset.icon));
export const row = (...x) => el("div", "row", ...x);
export const between = (...x) => el("div", "row between", ...x);
export const note = (...x) => el("p", "muted", ...x);
export const text = (...x) => el("p", "", ...x);
export function pic(src, alt = "간판 미리보기", style = "") {
  const i = el("img", style);
  i.alt = alt;
  i.src = src;
  i.draggable = false;
  return i;
}
export function choice(values, current, label, onChange) {
  const node = el("select");
  node.setAttribute("aria-label", label);
  for (const [k, v] of Object.entries(values)) node.add(new Option(v, k));
  node.value = current;
  if (onChange) node.onchange = () => action(() => onChange(node.value));
  return node;
}
export function box(heading, selected = false) {
  const i = el("input");
  i.type = "checkbox";
  i.checked = selected;
  return { input: i, node: el("label", "checkbox", i, heading) };
}
export function btn(label, fn, style = "button", symbol) {
  const b = el("button", style, symbol ? icon(symbol) : null, label);
  b.type = "button";
  b.onclick = () => action(fn);
  return b;
}
export function listen(selector, fn) {
  $(selector).onclick = () => action(fn);
}
export async function call(name, data = {}) {
  const r = await window.atelier[name](data);
  if (!r.ok) {
    throw Object.assign(new Error(r.error), { intent: r.action, known: true });
  }
  return r.data;
}
export async function action(fn) {
  try {
    return await fn();
  } catch (error) {
    if (!error.known) console.error("화면에서 작업을 마치지 못했습니다.", error.name);
    const sheet = modal("확인이 필요해요", "small");
    sheet.body.append(text(error.known ? error.message : "작업을 완료하지 못했어요. 잠시 후 다시 시도해 주세요."));
    if (error.intent === "usage")
      sheet.foot.append(btn("사용량 관리", () => call("link", { name: "usage" }), "button primary", "external"));
    sheet.foot.append(btn("닫기", sheet.close, error.intent ? "button" : "button ink"));
    sheet.show();
  }
}
let timer;
export function notice(message) {
  const t = $("#toast");
  clearTimeout(timer);
  t.textContent = message;
  t.hidden = false;
  timer = setTimeout(() => {
    t.hidden = true;
  }, 3700);
}
export function modal(label, size = "") {
  const host = el("dialog", size);
  host.setAttribute("aria-label", label);
  const close = () => host.close();
  const cross = btn("", close, "quiet square", "close");
  cross.setAttribute("aria-label", "닫기");
  cross.title = "닫기 (Esc)";
  const head = el("header", "modal-head", el("h2", "", label), cross);
  const body = el("div", "modal-body"),
    foot = el("footer", "modal-foot");
  host.append(head, body, foot);
  const sheet = {
    host,
    head,
    body,
    foot,
    close,
    show: () => {
      document.body.append(host);
      host.showModal();
      if (!body.querySelector("input,button,select,textarea,summary,[tabindex]")) body.tabIndex = 0;
    },
  };
  host.onclose = () => {
    sheet.onClose?.();
    host.remove();
  };
  return sheet;
}
export async function wait(label, fn, cancel) {
  const d = el("dialog", "waiting");
  d.setAttribute("aria-label", label);
  d.append(el("div", "spinner"), el("strong", "", label));
  if (cancel) d.append(btn("취소", cancel, "button"));
  d.oncancel = (e) => {
    e.preventDefault();
    if (cancel) void action(cancel);
  };
  document.body.append(d);
  d.showModal();
  try {
    return await fn();
  } finally {
    d.close();
    d.remove();
  }
}
export function ask(title, content, yes = "확인", style = "primary") {
  return new Promise((resolve) => {
    const sheet = modal(title, "small");
    sheet.body.append(content);
    sheet.onClose = () => resolve(false);
    sheet.foot.append(
      btn("취소", sheet.close),
      btn(
        yes,
        () => {
          resolve(true);
          sheet.close();
        },
        "button " + style
      )
    );
    sheet.show();
  });
}
export const mm = (v) => Number(v).toLocaleString("ko-KR", { maximumFractionDigits: 3 }) + " mm";
export const time = (v) =>
  new Date(v).toLocaleString("ko-KR", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
export function swatch(value) {
  const s = el("span", "swatch");
  s.style.backgroundColor = value;
  s.title = value;
  return s;
}

export const chip = (name, style = "") => el("span", "pill " + style, name);
export function header(title, sub, ...buttons) {
  $("#workspace-title").textContent = title;
  $("#workspace-actions").replaceChildren(...buttons.filter(Boolean));
  return el("div", "page-head", note(sub));
}
export function empty(iconName, title, description, ...buttons) {
  return el(
    "div",
    "empty",
    el("div", "empty-icon", icon(iconName)),
    el("h2", "", title),
    text(description),
    row(...buttons)
  );
}
