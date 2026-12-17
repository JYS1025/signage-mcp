Guide.ask = function (title, summary, accept) {
  var w = new Window("dialog", "간판공방   ·   " + title);
  w.orientation = "column";
  w.alignChildren = ["fill", "top"];
  w.margins = 22;
  w.spacing = 14;
  w.add("statictext", undefined, title).preferredSize.width = 440;
  var rows = summary.split("\n");
  var rendered = [];
  for (var i = 0; i < rows.length; i++) {
    var s = rows[i];
    while (s.length > 38) {
      rendered.push(s.slice(0, 38));
      s = s.slice(38);
    }
    if (s) rendered.push(s);
  }
  if (rendered.length > 12) {
    w.add("statictext", undefined, "아래를 스크롤해 변경할 항목과 저장 위치를 확인하세요.");
    var summaryView = w.add("edittext", undefined, rendered.join("\n"), {
      multiline: true,
      readonly: true,
      scrolling: true
    });
    summaryView.preferredSize.width = 460;
    summaryView.preferredSize.height = 260;
  } else {
    for (var r = 0; r < rendered.length; r++) w.add("statictext", undefined, rendered[r]);
  }
  var g = w.add("group");
  g.alignment = "right";
  var no = g.add("button", undefined, "취소", { name: "cancel" });
  var yes = g.add("button", undefined, accept);
  w.defaultElement = no;
  w.cancelElement = no;
  yes.onClick = function () {
    w.close(1);
  };
  return w.show() === 1;
};
