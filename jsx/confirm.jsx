Guide.clean = function (text) {
  return String(text)
    .replace(/[\x00-\x1f\x7f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, " ")
    .slice(0, 90);
};
Guide.confirmEdit = function (s, edits, dest) {
  var lines = [
    "원본   " + Guide.clean(s.name),
    "아트보드 " + (s.artboard + 1) + "   ·   이동 거리는 작업 문서 기준"
  ];
  for (var i = 0; i < edits.length; i++) {
    var e = edits[i],
      item = s.selected["ABCD".indexOf(e.key)],
      steps = [];
    lines.push(e.key + "   " + Guide.clean(item.text ? item.text.value : item.label || item.kind));
    if (e.replace) lines.push("새 문구   " + Guide.clean(e.replace));
    if (e.scale && e.scale !== 100) steps.push("크기 " + e.scale + "%");
    if (e.tracking) steps.push("자간 " + item.text.tracking + " → " + (item.text.tracking + e.tracking));
    if (e.dxMm) steps.push((e.dxMm > 0 ? "오른쪽 " : "왼쪽 ") + Math.abs(e.dxMm) + " mm");
    if (e.dyMm) steps.push((e.dyMm > 0 ? "아래 " : "위 ") + Math.abs(e.dyMm) + " mm");
    if (e.align)
      steps.push(e.align === "centerX" ? "가로 중앙" : e.align === "centerY" ? "세로 중앙" : "아트보드 중앙");
    if (steps.length) lines.push(steps.join("  ·  "));
  }
  lines.push("원본은 그대로 두고 새 복사본을 엽니다.");
  lines.push("저장 위치   " + String(dest.fsName));
  return Guide.ask("작업 복사본에 적용할까요?", lines.join("\n"), "복사본에 적용");
};
