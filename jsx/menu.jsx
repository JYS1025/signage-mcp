/* ScriptUI fallback for File > Scripts > Other Script. No network, dynamic source, or
   clipboard access. All dialogs are local, modal, and default to cancel. */
Guide.menu = function () {
  var state = Guide.capture();
  var w = new Window("dialog", "간판공방   ·   선택한 항목 수정");
  w.orientation = "column";
  w.alignChildren = ["fill", "top"];
  w.spacing = 12;
  w.margins = 20;
  w.add(
    "statictext",
    undefined,
    "현재 문서   " + Guide.clean(state.name).slice(0, 42) + "    /    아트보드 " + (state.artboard + 1)
  );
  var labels = [],
    k,
    entry;
  for (k = 0; k < state.selected.length; k++) {
    entry = state.selected[k];
    labels.push(
      "ABCD".charAt(k) +
        "    " +
        Guide.clean(entry.text ? entry.text.value : "벡터 · " + (entry.label || entry.kind)).slice(0, 28) +
        "    /    " +
        Guide.clean(entry.layer).slice(0, 18)
    );
  }
  var list = w.add("dropdownlist", undefined, labels);
  list.preferredSize.width = 412;
  list.selection = 0;
  var readout = w.add("statictext", undefined, "선택한 객체");
  readout.preferredSize.width = 412;
  function field(title, value, unit) {
    var g = w.add("group");
    g.alignChildren = ["left", "center"];
    g.add("statictext", undefined, title).preferredSize.width = 108;
    var number = g.add("edittext", undefined, value);
    number.characters = 9;
    g.add("statictext", undefined, unit);
    return number;
  }
  var factor = field("크기 (%)", "100", "현재 대비 75~125%");
  var tracking = field("자간 변화", "0", "좁게 − / 넓게 +");
  var dx = field("가로 이동 (mm)", "0", "왼쪽 − / 오른쪽 +");
  var dy = field("세로 이동 (mm)", "0", "위 − / 아래 +");
  var a = w.add("dropdownlist", undefined, [
    "기존 중심에서 이동",
    "아트보드 가로 중앙",
    "아트보드 세로 중앙",
    "아트보드 정중앙"
  ]);
  a.selection = 0;
  var change = w.add("checkbox", undefined, "문구 교체");
  var value = w.add("edittext", undefined, "");
  value.enabled = false;
  function load() {
    var item = state.selected[list.selection.index];
    readout.text = item.text
      ? item.text.font + "  ·  " + item.text.size + " pt   /   현재 자간 " + item.text.tracking
      : "벡터는 비율을 유지합니다.";
    change.value = false;
    change.enabled = tracking.enabled = !!item.text;
    value.enabled = false;
    value.text = item.text ? item.text.value : "";
    tracking.text = "0";
    factor.text = "100";
    dx.text = dy.text = "0";
    a.selection = 0;
    dx.enabled = dy.enabled = true;
  }
  list.onChange = load;
  load();
  change.onClick = function () {
    value.enabled = change.value;
  };
  a.onChange = function () {
    dx.enabled = dy.enabled = a.selection.index === 0;
    if (!dx.enabled) {
      dx.text = dy.text = "0";
    }
  };
  var info = w.add(
    "statictext",
    undefined,
    "이동 거리는 작업 문서 기준입니다. 새 폴더에 복사본과 PNG를 만듭니다."
  );
  info.preferredSize.width = 432;
  var buttons = w.add("group");
  buttons.alignment = "right";
  var cancel = buttons.add("button", undefined, "취소", { name: "cancel" });
  var next = buttons.add("button", undefined, "변경 확인");
  w.cancelElement = cancel;
  w.defaultElement = cancel;
  function read(field, limit, decimal) {
    var s = field.text.replace(/^\s+|\s+$/g, "");
    Guide.guard(
      (decimal ? /^[+-]?\d+(?:\.\d{1,2})?$/ : /^[+-]?\d+$/).test(s) && Math.abs(Number(s)) <= limit,
      "range"
    );
    return Number(s);
  }
  var edit;
  next.onClick = function () {
    try {
      edit = {
        key: "ABCD".charAt(list.selection.index),
        scale: read(factor, 125, false),
        tracking: read(tracking, 100, false),
        dxMm: read(dx, 500, true),
        dyMm: read(dy, 500, true)
      };
      Guide.guard(edit.scale >= 75, "range");
      if (a.selection.index) edit.align = ["", "centerX", "centerY", "center"][a.selection.index];
      if (change.value) {
        edit.replace = value.text.replace(/^\s+|\s+$/g, "");
        Guide.guard(/^[가-힣a-zA-Z0-9 ()·.&!+\-,'/]{1,60}$/.test(edit.replace) && /\S/.test(edit.replace), "text");
        if (edit.replace === state.selected[list.selection.index].text.value) delete edit.replace;
      }
      Guide.guard(
        edit.scale !== 100 || edit.tracking || edit.dxMm || edit.dyMm || edit.replace || edit.align,
        "unchanged"
      );
      w.close(1);
    } catch (e) {
      alert(messages[e.mcpCode] || messages.range);
    }
  };
  if (w.show() !== 1 || !edit) return;
  var parent = Folder.selectDialog("작업 복사본과 미리보기를 보관할 폴더를 고르세요.");
  if (!parent) return;
  Guide.guard(parent.exists && !parent.alias && !/^[/\\]{2}/.test(parent.fsName), "destination");
  var stamp = String(Guide.now()) + "-" + Math.floor(Math.random() * 1000000);
  var dest = new Folder(parent.fsName + "/signage-" + stamp);
  if (!Guide.confirmEdit(state, [edit], dest)) return;
  Guide.guard(!dest.exists && dest.create() && !dest.alias, "destination");
  var receipt = Guide.changeCopy(state, [edit], dest, stamp);
  var out = Guide.freshFile(dest, "receipt.json");
  MCP.writeResult(out.fsName, MCP.stringify({ ok: true, data: receipt }));
  Guide.guard(out.exists && out.length > 0, "output");
  alert(
    "작업 복사본을 열어 두었습니다. 원본 탭은 그대로입니다.\n문구와 배치를 확인하세요. 제작 전 검토가 필요합니다.\n\n" +
      dest.fsName
  );
};
