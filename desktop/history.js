import {
  el,
  btn,
  icon,
  pic,
  modal,
  ask,
  call,
  wait,
  mm,
  row,
  between,
  note,
  text,
  time,
  chip,
  header,
  empty,
} from "./ui.js";
async function openArtwork(session, ai) {
  const item = await wait("저장한 이미지와 파일 확인 중", () => call("aiRecord", { id: session.id }));
  const d = modal("Illustrator 작업 기록", "wide");
  const known = item.current && item.original !== false;
  d.body.append(
    between(el("h3", "", session.title), chip(known ? "파일 일치" : "파일 확인 필요", known ? "success" : "warm")),
    note(time(item.created) + " · Illustrator " + item.version + " · " + item.file)
  );
  if (!known)
    d.body.append(
      el(
        "p",
        "callout warm",
        "편집본 또는 시작 파일이 이동되거나 변경되었습니다. 아래 이미지는 저장 당시의 기록입니다. 현재 파일을 따로 확인하세요."
      )
    );
  const previews = el("div", "diff-pair");
  if (item.before) previews.append(note("수정 전"), pic(item.before, "수정 전 미리보기"));
  previews.append(note(item.before ? "수정 후" : "새 문서"), pic(item.after, "저장한 미리보기"));
  d.body.append(previews);
  if (item.pixels !== null)
    d.body.append(
      note(
        "색상 채널이 8단계 이상 바뀐 픽셀 " +
          item.pixels.toFixed(2) +
          "% · 바뀐 영역의 크기입니다. 품질 점수로 사용하지 않습니다."
      )
    );
  const add = btn(
    "자료실에 보관",
    async () => {
      if (
        !(await ask(
          "저장 당시의 미리보기를 등록할까요?",
          text("이미지에 보이는 문구가 포함됩니다. 스킬 분석에 사용할지는 등록 후 따로 선택할 수 있습니다."),
          "등록"
        ))
      )
        return;
      const saved = await wait("저장한 이미지 확인 중", () => call("aiArchive", { id: item.id }));
      add.textContent = saved.added ? "보관 완료" : "이미 보관됨";
      add.disabled = true;
    },
    "button",
    "library"
  );
  d.foot.append(
    btn("결과 폴더", () => call("aiResults", { id: item.id }), "button", "folder"),
    ai.visual(item.id, true, !!item.before),
    add,
    btn("완료", d.close, "button primary")
  );
  d.show();
}
export async function openHistory(studio) {
  const { page } = studio;
  const [docs, live] = await Promise.all([call("history"), call("aiHistory")]);
  if (studio.active() !== "history") return;
  const top = header(
    "작업 기록",
    "이전 작업을 열고 수정해도 원래 시안은 그대로 남습니다.",
    btn("연습 시안 열기", () => studio.load("sample"), "button", "pen")
  );
  const log = el("div", "history-panes");
  if (live.pending)
    log.append(
      el(
        "div",
        "callout warm",
        between(
          text("완료 기록을 확인할 수 없는 폴더가 " + live.pending + "개 있습니다."),
          btn("결과 폴더", () => call("aiResults"), "button", "folder")
        )
      )
    );
  if (live.items.length) {
    const list = el("div", "records");
    for (const v of live.items) {
      const entry = btn("", () => openArtwork(v, studio.ai), "record snapshot-record");
      entry.append(
        icon("cursor"),
        el("div", "", el("h3", "", v.title), note(time(v.created))),
        text(v.operation === "copy" ? "선택 항목 복사본" : "새 간판"),
        chip(v.operation === "copy" ? "수정 전 · 후" : "생성 시안"),
        row("검토", icon("right"))
      );
      list.append(entry);
    }
    log.append(el("h2", "", "Illustrator"), list);
  }
  if (!live.pending && !live.items.length) log.hidden = true;
  if (!docs.length) {
    if (live.items.length) {
      page.replaceChildren(top, log);
      return;
    }
    page.replaceChildren(
      top,
      log,
      empty(
        "clock",
        "첫 시안을 만들어 보세요",
        "시안을 만들면 여기에 초안과 수정안이 함께 저장됩니다.",
        btn("시안 만들기", () => studio.nav("editor"), "button primary", "plus")
      )
    );
    return;
  }
  const table = el("div", "records");
  for (const doc of docs) {
    const open = btn("", () => studio.load(doc.id), "record");
    const used = [
      ...new Set(doc.used.map((t) => ({ ai: "AI 제안", skill: "스킬", reference: "자료실" })[t.source.kind])),
    ].join(" · ");
    open.append(
      icon("clock"),
      el("div", "", el("h3", "", doc.name), note(time(doc.date) + (used ? " · " + used : ""))),
      text(mm(doc.width) + " × " + mm(doc.height)),
      chip("초안 · 수정안"),
      row("열기", icon("right"))
    );
    table.append(open);
  }
  page.replaceChildren(top, log, ...(live.items.length ? [el("h2", "", "간판공방 시안")] : []), table);
}
