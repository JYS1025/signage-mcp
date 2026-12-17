import { el, btn, between, text, note, modal, call, action } from "./ui.js";

export const hostLabel = (service) => (service === "claude" ? "Claude Desktop" : "Antigravity");
export const modeLabel = (mode) => (mode === "mcp" ? "도구 연결" : "직접 전달");
export const nameOf = (service) => ({ claude: "Claude", gemini: "Gemini", chatgpt: "ChatGPT" })[service];
export const official = (service, mode) => (mode === "mcp" ? hostLabel(service) : nameOf(service));
async function open(service, mode) {
  const result = await call("openAccount", { service, mode });
  return result.opened;
}
function setupHelp(service, result) {
  const claude = service === "claude";
  const d = modal(
    claude ? "Claude에 확장 설치" : result.changed ? "Antigravity 설정 추가" : "이미 추가한 도구입니다",
    "small"
  );
  d.body.append(
    ...(claude
      ? [
          text("열린 폴더의 signage-studio.mcpb 파일을 두 번 클릭하고 Claude에서 설치를 확인하세요."),
          note(
            "열리지 않으면 Claude 설정 → 데스크톱 앱 → 확장 관리 → 고급 설정 → 확장 설치에서 같은 파일을 선택하세요."
          ),
          note(
            "이 컴퓨터에서만 쓰는 파일입니다. 앱을 옮기면 다시 만들어 주세요. 설치가 제한된 기기에서는 직접 전달을 이용하세요."
          ),
        ]
      : [
          text("Antigravity의 Customizations → Installed → MCP Servers에서 signage-studio를 확인해 주세요."),
          note(
            "목록이 갱신되지 않으면 진행하던 작업을 저장한 뒤 Antigravity를 다시 열어 주세요. 원할 때 같은 목록에서 제거할 수 있어요."
          ),
          ...(result.backup ? [note("기존 설정은 같은 폴더에 별도로 보관했습니다.")] : []),
        ])
  );
  d.body.append(note("공식 앱에서 본인 계정으로 로그인하세요. 간판공방에는 로그인 정보가 전달되지 않습니다."));
  d.foot.append(
    btn("닫기", d.close),
    btn(
      hostLabel(service) + " 열기",
      async () => {
        if (!(await open(service, "mcp"))) {
          d.body.append(text("설치된 앱을 직접 열어 주세요."));
          return;
        }
        d.close();
      },
      "button primary",
      "external"
    )
  );
  d.show();
}
export function externalPanel(service, state, panel, entry, choose, run) {
  const name = nameOf(service);
  const claude = service === "claude";
  const desktop = hostLabel(service);
  const current = state.external === service;
  let mode = current ? state.route : "copy";
  const segment = el("div", "delivery-method");
  segment.setAttribute("role", "group");
  segment.setAttribute("aria-label", "계정 이용 방식");
  const content = el("div", "delivery-explanation");
  const actions = el("div", "delivery-actions");
  entry.append(actions);
  const outcome = el("p", "inline-error");
  outcome.hidden = true;
  outcome.setAttribute("role", "alert");
  panel.append(
    el("h3", "", name + " 계정으로 사용하기"),
    text("공식 앱에서 로그인하세요. 계정에 적용되는 사용 한도와 추가 사용 설정을 확인하세요."),
    segment,
    content,
    outcome
  );
  const controls = ["copy", "mcp"].map((k) => {
    const b = btn(
      modeLabel(k),
      () => {
        mode = k;
        draw();
      },
      "route-button"
    );
    segment.append(b);
    return b;
  });
  function draw() {
    outcome.hidden = true;
    const tool = mode === "mcp";
    controls.forEach((b, i) => b.setAttribute("aria-pressed", String(tool === !!i)));
    content.replaceChildren();
    if (tool) {
      content.append(
        text(
          desktop +
            "에 간판공방 도구를 한 번 추가하세요. 연결 문장을 대화에 붙여넣고 보내면 제안을 여기에서 받을 수 있어요."
        ),
        note(
          claude
            ? "Claude Desktop의 로컬 확장 기능을 이용합니다."
            : "개인 Google 계정으로 로그인한 뒤 Gemini 모델을 선택하세요. 이용 가능한 모델은 계정에 따라 달라요."
        ),
        btn(
          claude ? "Claude 확장 만들기" : "Antigravity에 도구 추가",
          async () => {
            const result = await call("setupAccount", { service });
            if (!result.cancelled) setupHelp(service, result);
          },
          "button setup",
          "plus"
        ),
        between(
          btn("설치 안내", () => call("link", { name: claude ? "claudeHelp" : "googleHelp" }), "link", "external"),
          btn(
            "앱 다운로드",
            () => call("link", { name: claude ? "claudeInstall" : "googleInstall" }),
            "link",
            "download"
          )
        )
      );
    } else {
      content.append(
        text("평소 쓰는 " + name + " 채팅에 요청문을 붙여넣고, 답변을 복사해 간판공방으로 가져오세요."),
        note("추가 설치 없이 기본 브라우저에서 시작할 수 있어요.")
      );
    }
    const selected = current && mode === state.route;
    if (current)
      content.append(
        between(
          el("span", "pill", modeLabel(state.route) + " 선택됨"),
          btn("선택 해제", () => run(() => choose(null)), "link")
        )
      );
    const enter = btn(
      (tool ? desktop : name) + " 열기",
      async () => {
        outcome.hidden = true;
        if (!(await open(service, mode))) {
          outcome.textContent = desktop + "를 찾지 못했어요. 앱을 직접 열거나 ‘직접 전달’을 선택하세요.";
          outcome.hidden = false;
          outcome.scrollIntoView({ block: "nearest" });
        }
      },
      "button",
      "external"
    );
    enter.title = "공식 서비스에서 로그인";
    actions.replaceChildren(
      enter,
      btn(
        selected ? "완료" : name + " 선택",
        () => run(() => choose(mode)),
        "button primary",
        selected ? "ok" : "right"
      )
    );
  }
  draw();
}

// The user always presses a copy action. We never read the system clipboard,
// enter text into another app, dispatch keystrokes, or ask for its session token.
export async function sendOutside(ticket, receive) {
  const info = await call("handoff", { id: ticket.id });
  const { host, mode, image } = info;
  const mcp = mode === "mcp",
    app = official(host, mode);
  const d = modal(app + "에서 계속하기", "transfer-sheet");
  const stage = el("strong", "stage");
  stage.setAttribute("role", "status");
  const time = el("span", "time");
  const hint = el("p", "muted");
  const error = el("p", "inline-error");
  error.hidden = true;
  error.setAttribute("role", "alert");
  const result = el("textarea", "answer");
  result.setAttribute("aria-label", "공식 채팅 답변");
  result.placeholder = "가져온 답변을 여기에 붙여넣으세요.";
  result.maxLength = 48000;
  result.spellcheck = false;
  let busy = false,
    accepted = false,
    stageName = "waiting",
    timer;
  const copy = async () => {
    error.hidden = true;
    await call("copyApproved", { id: ticket.id, image: false });
    hint.textContent = "복사했어요. " + app + "의 새 대화에 붙여넣어 주세요.";
    if (!(await open(host, mode))) {
      error.textContent = "복사는 끝났어요. " + app + "를 직접 열어 붙여넣어 주세요.";
      error.hidden = false;
    }
  };
  const send = btn(
    mcp ? "연결 문장 복사하고 열기" : "요청문 복사하고 열기",
    copy,
    "button primary wide-transfer",
    "external"
  );
  const copyImage = btn(
    "이미지 복사",
    async () => {
      await call("copyApproved", { id: ticket.id, image: true });
      hint.textContent = "이미지를 복사했어요. 요청문을 넣은 대화에 이미지를 붙여넣으세요.";
    },
    "button wide-transfer",
    "copy"
  );
  const collect = btn(
    "답변 확인",
    async () => {
      if (busy) return;
      busy = true;
      error.hidden = true;
      collect.disabled = true;
      let value;
      try {
        value = await call("submit", { id: ticket.id, ...(mcp ? {} : { answer: result.value }) });
      } catch (e) {
        error.textContent = e.known ? e.message : "답변을 확인하지 못했어요. 전체 답변을 복사해 주세요.";
        error.hidden = false;
        error.scrollIntoView({ block: "nearest" });
        busy = false;
        collect.disabled = false;
        return;
      }
      accepted = true;
      d.close();
      await receive(value);
    },
    "button primary",
    "check"
  );
  collect.disabled = true;
  result.oninput = () => {
    collect.disabled = busy || !result.value.trim() || stageName === "expired";
  };
  const instructions = el(
    "ol",
    "transfer-steps",
    el("li", "", "아래 버튼으로 " + (mcp ? "연결 문장" : "요청문") + "을 복사합니다."),
    el(
      "li",
      "",
      app +
        "에서 본인 계정으로 로그인한 뒤 새 대화에 붙여넣고 " +
        (!mcp && image ? "이미지도 붙여넣어 " : "") +
        "보내세요."
    ),
    el(
      "li",
      "",
      mcp ? "도구 사용을 확인하고, 여기로 돌아와 답변을 검토하세요." : "답변 전체를 복사해 아래에 붙여넣으세요."
    )
  );
  d.body.append(between(stage, time), instructions, send);
  if (!mcp && image) d.body.append(copyImage);
  hint.textContent = mcp
    ? app +
      "에만 붙여넣으세요. 연결 문장의 일회용 코드로 이 컴퓨터에서 승인한 요청" +
      (image ? "과 이미지" : "") +
      "을 받을 수 있어요."
    : "복사한 내용은 기기의 클립보드 기록이나 동기화에 남을 수 있습니다.";
  d.body.append(hint);
  if (!mcp) d.body.append(result);
  d.body.append(error);
  d.foot.append(btn("취소", d.close), collect);
  const refresh = (next) => {
    if (stageName !== next || !stage.textContent) {
      stageName = next;
      stage.textContent = {
        waiting: "요청 준비 완료",
        opened: "도구로 전달했어요",
        ready: "제안이 도착했어요",
        expired: "요청이 만료됐어요",
      }[next];
      stage.classList.toggle("arrived", next === "ready");
      if (next === "ready") {
        instructions.hidden = send.hidden = true;
        hint.textContent = "답변 확인을 눌러 제안을 검토하세요. 아직 바뀐 작업은 없어요.";
        collect.disabled = false;
      } else if (next === "opened") {
        send.disabled = true;
        hint.textContent = "공식 앱의 응답을 기다립니다. 취소하면 더 이상 답변을 받지 않습니다.";
      } else if (next === "expired") {
        send.disabled = copyImage.disabled = collect.disabled = result.disabled = true;
        hint.textContent = "닫은 뒤 요청 내용을 다시 확인해 주세요.";
      }
    }
    const left = Math.max(0, Math.ceil((info.until - Date.now()) / 1000));
    time.textContent =
      next === "expired" ? "" : Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0") + " 남음";
  };
  async function poll() {
    if (!d.host.open || accepted) return;
    if (!busy) {
      try {
        const now = mcp
          ? (await call("transferStatus", { id: ticket.id })).stage
          : Date.now() < info.until
            ? "waiting"
            : "expired";
        if (!busy && d.host.open) refresh(now);
      } catch {
        if (!busy && d.host.open) refresh("expired");
      }
    }
    if (d.host.open && stageName !== "expired") timer = setTimeout(poll, 750);
  }
  d.onClose = () => {
    clearTimeout(timer);
    if (!accepted) void action(() => call("cancel", { id: ticket.id }));
    result.value = "";
  };
  refresh("waiting");
  d.show();
  void poll();
}
