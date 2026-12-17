/* A fixed, synthetic training sign. A new document remains open for the next command. */
Guide.lesson = function (job) {
  Sign.guards(job);
  var parent = Folder.selectDialog("연습 간판과 PNG를 저장할 로컬 폴더를 고르세요.");
  if (!parent) return;
  Guide.guard(parent.exists && !parent.alias && !/^[/\\]{2}/.test(parent.fsName), "destination");
  var stamp = String(Guide.now()) + "-" + Math.floor(Math.random() * 1000000);
  var dir = new Folder(parent.fsName + "/signage-example-" + stamp);
  if (
    !Guide.ask(
      "치과 연습 간판 만들기",
      "서울바른치과   ·   02-0000-0000\n합성 상호와 시험용 로고를 사용합니다.\n4000 × 900 mm   ·   1/10   ·   RGB\n열려 있는 문서를 그대로 두고 새 문서를 만듭니다.\n저장 위치   " +
        dir.fsName,
      "연습 간판 만들기"
    )
  )
    return;
  Guide.guard(!dir.exists && dir.create() && !dir.alias, "destination");
  var receipt = Guide.create(job, dir, stamp);
  var out = Guide.freshFile(dir, "receipt.json");
  MCP.writeResult(out.fsName, MCP.stringify({ ok: true, data: receipt }));
  Guide.guard(out.exists && out.length > 0, "output");
  alert(
    "연습 간판을 열었습니다.\n\n선택 도구(V)로 상호를 한 번 클릭한 뒤\n파일 > 스크립트 > 기타 스크립트에서\n02-선택수정.jsx를 실행하세요.\n\n" +
      dir.fsName
  );
};
