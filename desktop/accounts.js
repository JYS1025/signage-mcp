import {
  $,
  el,
  btn,
  pic,
  icon,
  modal,
  ask,
  call,
  action,
  wait,
  notice,
  row,
  note,
  text,
  between,
  choice,
} from "./ui.js";

import { externalPanel, modeLabel, sendOutside } from "./delivery.js";
const names = { chatgpt: "ChatGPT", claude: "Claude", gemini: "Gemini" };
const direct = (label, name) => btn(label, () => call("link", { name }), "link", "external");
const cancel = () => call("cancel");
export function providers() {
  let state;
  const connected = () => !!state && (state.external === state.selected || state.ready[state.selected] === true);
  function set(data) {
    state = data;
    const p = data.selected,
      ok = connected(),
      plan = p === "chatgpt" && ok;
    $("#account span").textContent = ok ? names[p] : "AI 연결";
    $("#panel-account span").textContent = ok ? names[p] : "AI 연결";
    $("#panel-ai span").textContent = ok ? names[p] : "AI 연결";
    $("#panel-ai").classList.toggle("connected", ok);
    $("#panel-account").classList.toggle("connected", ok);
    $("#account").classList.toggle("connected", ok);
    $("#service span").textContent = names[p];
    $("#ask span").textContent = ok ? "요청 확인" : "AI 연결하기";
    $("#usage").hidden = !plan;
    $("#billing").textContent = ok
      ? plan
        ? "ChatGPT 플랜 사용 중"
        : names[p] + " · " + modeLabel(state.route)
      : "구독 계정 선택";
    $("#attach").checked = false;
  }
  function welcomed() {
    const d = modal("ChatGPT 플랜을 연결했어요", "small");
    d.body.append(
      text("간판공방에서 승인한 AI 요청에 ChatGPT 플랜 또는 사용 가능한 크레딧이 쓰입니다."),
      note("ChatGPT 설정에서 이 앱의 사용량과 한도를 관리할 수 있어요."),
      direct("사용량 관리", "usage")
    );
    d.foot.append(btn("확인", d.close, "button ink"));
    d.show();
  }
  function open() {
    const d = modal("AI 연결", "account-sheet");
    let service = state.selected;
    const tabs = el("div", "provider-tabs"),
      panel = el("div", "provider-panel");
    tabs.setAttribute("role", "group");
    tabs.setAttribute("aria-label", "AI 서비스 선택");
    const intro = note("구독 계정을 선택하세요. API 키는 필요 없어요.");
    const message = el("p", "inline-error");
    message.hidden = true;
    message.setAttribute("role", "alert");
    d.body.append(intro, tabs, panel, message);
    const privacy = note("승인한 내용만 보냅니다.");
    const entry = el("div", "sticky-entry");
    const privacyLine = row(icon("lock"), privacy);
    privacyLine.classList.add("account-privacy");
    d.body.append(privacyLine);
    d.foot.append(entry);
    async function link(fn) {
      message.hidden = true;
      try {
        await fn();
      } catch (e) {
        if (!e.known) throw e;
        message.textContent = e.message;
        message.hidden = false;
        message.scrollIntoView({ block: "nearest" });
      }
    }
    async function login(id) {
      await link(async () => {
        const r = await wait(
          "기본 브라우저에서 ChatGPT 로그인을 마쳐 주세요",
          () => call("login", { id }),
          cancel
        );
        set(r.state);
        if (r.usable) {
          d.close();
          if (r.welcome) welcomed();
          else notice("ChatGPT 연결을 확인했어요.");
        } else {
          draw();
          message.textContent =
            "플랜 사용을 허용하지 않아 요청을 보내지 않았어요. 계정에 따라 사용이 제한될 수 있습니다.";
          message.hidden = false;
          message.scrollIntoView({ block: "nearest" });
        }
      });
    }
    async function disconnect(id, previous = service) {
      const yes = previous === "chatgpt" ? "로그아웃" : "키 삭제";
      if (
        !(await ask(
          (names[previous] || "OpenAI") + " " + (previous === "chatgpt" ? "연결 해제" : "이전 키 삭제"),
          text(
            previous === "chatgpt"
              ? "이 기기에서 로그아웃합니다. 다시 로그인할 수 있도록 계정 연결 기록은 남습니다."
              : "이 컴퓨터에 저장한 API 키를 삭제합니다. 발급처의 키는 그대로 유지됩니다."
          ),
          yes
        ))
      )
        return;
      await link(async () => {
        const r = await wait("연결 해제 중", () => call("disconnect", { service: previous, id }));
        set(r.state);
        draw();
        if (!r.confirmed) {
          message.textContent =
            "이 앱에서는 로그아웃했지만 원격 해제는 확인하지 못했어요. ChatGPT 설정을 확인해 주세요.";
          message.hidden = false;
          message.scrollIntoView({ block: "nearest" });
        }
      });
    }
    async function select(id) {
      await link(async () => {
        set(await call("select", { service, id }));
        d.close();
        notice(names[service] + "를 선택했어요.");
      });
    }
    const tabButtons = [];
    for (const [k, label] of Object.entries(names)) {
      const b = btn(
        label,
        () => {
          if (service === k) return;
          service = k;
          draw();
          d.body.scrollTop = 0;
        },
        "provider-tab"
      );
      tabs.append(b);
      tabButtons.push([k, b]);
    }
    function draw() {
      panel.replaceChildren();
      entry.replaceChildren();
      message.hidden = true;
      for (const [k, b] of tabButtons) {
        b.classList.toggle("selected", k === service);
        b.classList.toggle("ready", !!state.ready[k]);
        b.setAttribute("aria-pressed", k === service);
      }
      privacy.textContent =
        service === "chatgpt" ? "연결 정보를 이 기기에 암호화해 저장해요." : "비밀번호를 받지 않아요.";
      if (state.unavailable)
        panel.append(el("p", "callout warm", "보안 저장소를 열 수 없어요. 키체인 접근을 확인해 주세요."));
      if (service === "chatgpt") {
        const current = state.accounts.find((a) => a.id === state.current) || state.accounts[0];
        const chosen = current?.usable && current.id === state.current && state.selected === "chatgpt";
        const sign = btn("", () => login(), "button login");
        sign.append(pic("./chatgpt-logo-white.svg", ""), "Sign in with ChatGPT");
        if (!current) {
          panel.append(
            el("h3", "", "ChatGPT 계정으로 사용하기"),
            text("브라우저에서 로그인하고 간판공방의 플랜 사용을 허용하세요."),
            note(
              "사용 가능한 계정의 구독 한도와 허용한 크레딧이 적용됩니다. 로그인할 때 작업 자료를 보내지 않아요."
            ),
            between(direct("플랜 안내", "help"), direct("사용량 관리", "usage"))
          );
          entry.append(sign);
        } else {
          const status = current.usable
            ? chosen
              ? "ChatGPT 플랜 사용 중"
              : "ChatGPT 계정 연결됨"
            : current.signedIn
              ? "플랜 사용 동의 필요"
              : "ChatGPT 로그아웃됨";
          panel.append(
            el("h3", "", status),
            note(
              current.usable
                ? "사용량과 허용한 크레딧은 ChatGPT 설정에서 확인할 수 있어요."
                : current.signedIn
                  ? "브라우저에서 이 앱의 플랜 사용을 허용해 주세요."
                  : "같은 계정으로 다시 로그인하거나 다른 계정을 추가하세요."
            )
          );
          const resume = (a) =>
            btn(a.signedIn ? "플랜 사용 허용" : "다시 로그인", () => login(a.id), "button primary");
          for (const a of [current, ...state.accounts.filter((a) => a.id !== current.id)]) {
            const primary = a.id === current.id;
            const info = el(
              "div",
              "profile-identity",
              el("strong", "", a.label),
              note(
                a.usable
                  ? primary && chosen
                    ? "사용 중"
                    : "연결됨"
                  : a.signedIn
                    ? "사용 동의 필요"
                    : "로그아웃됨"
              )
            );
            const controls = row();
            if (!primary) controls.append(a.usable ? btn("선택", () => select(a.id)) : resume(a));
            if (a.signedIn) controls.append(btn("로그아웃", () => disconnect(a.id), "quiet"));
            panel.append(el("div", "profile", info, controls.childElementCount ? controls : null));
          }
          const add = el(
            "details",
            "extra-account",
            el("summary", "", "다른 계정 추가", icon("down")),
            note("사용할 분의 계정으로 브라우저에서 직접 로그인하세요."),
            sign
          );
          panel.append(add);
          entry.append(
            el(
              "div",
              "delivery-actions",
              btn("사용량 관리", () => call("link", { name: "usage" }), "button", "external"),
              chosen
                ? btn("완료", d.close, "button primary", "ok")
                : current.usable
                  ? btn("ChatGPT 선택", () => select(current.id), "button primary", "right")
                  : resume(current)
            )
          );
        }
      } else {
        externalPanel(
          service,
          state,
          panel,
          entry,
          async (mode) => {
            if (!mode) {
              set(await call("leaveApp"));
              draw();
              return;
            }
            set(await call("selectApp", { service, mode }));
            d.close();
            notice(names[service] + " · " + modeLabel(mode) + " 방식을 선택했어요.");
          },
          link
        );
      }
      if (state.inactiveKeys?.length) {
        const legacy = el(
          "details",
          "legacy-keys",
          el("summary", "", "이전 키 관리", icon("down")),
          note("이전 버전에서 저장한 API 키는 사용하지 않습니다. 이 기기에서 삭제할 수 있어요.")
        );
        for (const p of state.inactiveKeys)
          legacy.append(btn((names[p] || "OpenAI") + " 키 삭제", () => disconnect(undefined, p), "link"));
        panel.append(legacy);
      }
    }
    draw();
    d.show();
  }
  async function request(command, args, receive) {
    if (!connected()) {
      open();
      return;
    }
    let catalog;
    try {
      catalog = state.external
        ? await call("models")
        : await wait("계정에서 사용할 수 있는 모델을 확인하고 있어요", () => call("models"), cancel);
    } catch (error) {
      try {
        set(await call("state"));
      } catch {}
      throw error;
    }
    const p = catalog.service;
    const external = !!catalog.external;
    const d = modal(names[p] + "에 보낼 내용", "medium");
    const select = choice(
      Object.fromEntries(catalog.list.map((m) => [m.id, m.name])),
      catalog.choice,
      external ? "계정 이용 방식" : "모델 선택"
    );
    const content = el("div", "transmission");
    const submit = btn(
      external ? "계속" : names[p] + "에 보내기",
      async () => {
        if (!ticket || submit.disabled) return;
        const id = ticket.id;
        if (external) {
          sent = true;
          submit.disabled = true;
          const hand = ticket;
          d.close();
          try {
            await sendOutside(hand, receive);
          } catch (err) {
            await call("cancel", { id });
            throw err;
          }
          return;
        }
        sent = true;
        d.close();
        try {
          const result = await wait(names[p] + "에서 검토하고 있어요", () => call("submit", { id }), cancel);
          await receive(result);
        } finally {
          try {
            set(await call("state"));
          } catch {}
        }
      },
      "button primary",
      "arrow"
    );
    let ticket,
      seq = 0,
      sent = false;
    async function prepare() {
      const current = ++seq;
      ticket = null;
      submit.disabled = true;
      const result = await call(command, { ...args, service: p, model: select.value });
      if (current !== seq) return;
      ticket = result;
      const exact = el(
        "details",
        "",
        el("summary", "", "전송할 전체 문장과 설정", icon("down")),
        el("pre", "", ticket.text)
      );
      content.replaceChildren(el("div", "request-text", ticket.request));
      if (command === "aiPrompt")
        content.append(
          note(
            "선택 항목의 종류·크기·위치·자간과 요청 문장을 보냅니다. 기존 문구와 문서 이름은 자동으로 넣지 않습니다."
          )
        );
      if (ticket.context)
        content.append(
          note(
            "현재 업종, 글자 수, 전화번호 유무, 규격과 색·크기 설정도 포함합니다. 입력란의 상호와 전화번호는 자동으로 넣지 않습니다."
          )
        );
      if (ticket.image)
        content.append(
          pic(ticket.image, "전송할 미리보기", "dialog-image"),
          el(
            "p",
            "callout warm",
            "이 이미지에 보이는 문구와 연락처도 전송됩니다. 고객 동의와 데이터 처리 조건을 확인하세요."
          )
        );
      else content.append(note("이미지와 원본 파일은 포함하지 않습니다."));
      content.append(exact);
      submit.disabled = false;
    }
    select.onchange = () => action(prepare);
    const refresh = btn(
      "",
      async () => {
        submit.disabled = true;
        ticket = null;
        const list = await wait("모델 목록을 새로 받고 있어요", () => call("models", { force: true }), cancel);
        select.replaceChildren(...list.list.map((m) => new Option(m.name, m.id)));
        select.value = list.choice;
        await prepare();
      },
      "button square",
      "refresh"
    );
    refresh.title = "모델 목록 다시 받기";
    refresh.setAttribute("aria-label", refresh.title);
    if (external) {
      const hint = note();
      function explain() {
        hint.textContent =
          select.value === "mcp"
            ? (p === "claude" ? "Claude Desktop" : "Antigravity") +
              "에 도구를 미리 추가해 주세요. 다음 단계에서 연결 문장을 복사합니다."
            : "공식 채팅에 요청을 직접 붙여넣고 답변을 가져옵니다. 다음 단계에서 복사할 수 있어요.";
      }
      select.addEventListener("change", explain);
      explain();
      d.body.append(
        row(select),
        hint,
        content,
        note("내 계정의 이용 조건이 적용됩니다. 외부 처리가 허용된 자료만 전달하세요.")
      );
    } else {
      d.body.append(
        row(select, refresh),
        between(note("ChatGPT 플랜 사용 중 · 허용한 크레딧 적용 가능"), direct("사용량 관리", "usage")),
        content
      );
    }
    d.foot.append(btn("취소", d.close), submit);
    d.onClose = () => {
      if (!sent) void action(() => call("cancel", { id: ticket?.id }));
    };
    await prepare();
    d.show();
  }
  function visual(id, illustrator, compare = true) {
    return btn(
      compare ? "AI로 비교" : "AI로 검토",
      () =>
        request("aiVisual", { id, illustrator }, (result) => {
          const d = modal("시각 검토 의견", "medium");
          if (compare) {
            const name = { after: "수정안", before: "원안", unclear: "선호 보류" }[result.choice];
            d.body.append(between(el("h3", "", "AI가 제안한 후보"), el("span", "pill", name)));
          }
          for (const f of result.findings)
            d.body.append(el("div", "visual-finding", el("strong", "", f.topic), text(f.note)));
          d.body.append(
            note(
              "시각적인 참고 의견입니다. 어느 버전도 자동으로 바뀌지 않습니다. 문구·축척과 출력 조건을 별도로 확인하세요."
            )
          );
          d.foot.append(btn("완료", d.close, "button primary"));
          d.show();
        }),
      "button",
      "spark"
    );
  }
  return { set, open, connected, request, visual };
}
