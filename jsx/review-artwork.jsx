/* Read only the active artboard of each already-open, explicitly prepared AI copy.
   All document identities must match before any artwork is inspected. */
Guide.ink = function (c) {
  if (!c) return null;
  var r = Guide.round;
  if (c.typename === "RGBColor") return ["RGB", r(c.red), r(c.green), r(c.blue)];
  if (c.typename === "CMYKColor") return ["CMYK", r(c.cyan), r(c.magenta), r(c.yellow), r(c.black)];
  if (c.typename === "GrayColor") return ["Gray", r(c.gray)];
  if (c.typename === "SpotColor") return ["SpotTint", r(c.tint)];
  return null;
};
Guide.readStyle = function (it, node) {
  // Only homogeneous horizontal point text produces typographic evidence. Do not serialize text.
  try {
    if (
      it.kind !== TextType.POINTTEXT ||
      it.orientation !== TextOrientation.HORIZONTAL ||
      it.nextFrame ||
      it.previousFrame ||
      (it.lines && it.lines.length !== 1)
    )
      return;
    var m = it.matrix;
    if (m && (Math.abs(m.mValueB) > 0.001 || Math.abs(m.mValueC) > 0.001 || m.mValueA <= 0 || m.mValueD <= 0))
      return;
    var chars = it.characters,
      a,
      s,
      first,
      ink,
      i;
    if (!chars.length || chars.length > 120) return;
    for (i = 0; i < chars.length; i++) {
      a = chars[i].characterAttributes;
      if (
        (a.rotation || 0) !== 0 ||
        (a.verticalScale || 100) !== 100 ||
        (a.horizontalScale || 100) !== 100 ||
        (a.baselineShift || 0) !== 0 ||
        !a.textFont ||
        !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(a.textFont.name)
      )
        return;
      s = { sizePt: Guide.round(a.size) };
      if (s.sizePt <= 0) return;
      if (
        typeof a.tracking === "number" &&
        Math.floor(a.tracking) === a.tracking &&
        a.tracking >= -1000 &&
        a.tracking <= 10000
      )
        s.tracking = a.tracking;
      s.font = a.textFont.name;
      if (i === 0) {
        first = s;
        ink = Guide.ink(a.fillColor);
      } else if (!Guide.same(s, first) || !Guide.same(ink, Guide.ink(a.fillColor))) return;
    }
    node.style = first;
    if (ink) node.fill = ink;
  } catch (ignored) {
    // Missing fonts or incomplete attributes provide no reliable evidence.
  }
};
Guide.readTree = function (doc, view, until) {
  var nodes = [],
    seen = 0;
  function add(node) {
    Guide.guard(nodes.length < 5000, "limit");
    nodes.push(node);
    return nodes.length - 1;
  }
  function walk(container, parent, depth) {
    Guide.guard(depth <= 32 && Guide.now() <= until, "limit");
    var k, i, items, child, it, t, b, node, paint, ink, id;
    if (container === doc || container.typename === "Layer") {
      for (k = 0; k < container.layers.length; k++) {
        child = container.layers[k];
        if (child.visible === false || child.template || child.opacity === 0) continue;
        id = add({ parent: parent, kind: "layer" });
        walk(child, id, depth + 1);
      }
    }
    if (container === doc) return;
    items = container.pageItems;
    for (i = 0; i < items.length; i++) {
      Guide.guard(++seen <= 25000 && Guide.now() <= until, "limit");
      it = items[i];
      if (it.parent !== container || it.hidden || it.opacity === 0 || (it.typename === "PathItem" && it.guides))
        continue;
      t = it.typename;
      b = Guide.rect(it, view);
      if (b.x + b.width <= 0 || b.y + b.height <= 0 || b.x >= view.width || b.y >= view.height) continue;
      node = { parent: parent, box: [b.x, b.y, b.width, b.height], kind: "other" };
      if (t === "GroupItem") {
        node.kind = it.clipped ? "masked" : "group";
        id = add(node);
        if (!it.clipped) walk(it, id, depth + 1);
        continue;
      }
      if (t === "PathItem" || t === "CompoundPathItem") {
        node.kind = t === "PathItem" ? "path" : "compound";
        paint = t === "PathItem" ? it : it.pathItems.length ? it.pathItems[0] : null;
        if (paint && paint.filled && (ink = Guide.ink(paint.fillColor))) node.fill = ink;
        if (paint && paint.stroked) node.strokePt = Guide.round(paint.strokeWidth);
      } else if (t === "TextFrame") {
        node.kind = "text";
        Guide.readStyle(it, node);
      } else if (t === "RasterItem") node.kind = "raster";
      add(node);
    }
  }
  walk(doc, -1, 0);
  return nodes;
};
Guide.readBoards = function (inputs, folder, until) {
  var count = inputs.length;
  Guide.guard(parseFloat(app.version) >= 24, "version");
  Guide.guard(count >= 1 && count <= 12 && app.documents.length === count, "studySet");
  if (
    !Guide.ask(
      "열어 둔 AI 사본 " + count + "개의 현재 아트보드를 검토할까요?",
      "같은 업종 폴더의 비식별 사본만 열려 있는지 확인하세요.\n창을 바꾸거나 닫지 말고 기다려 주세요.\n객체 위치·색·문자 서식과 검토용 그림을 이 컴퓨터에서 분석합니다.\n문서를 저장하거나 수정하지 않습니다."
    )
  )
    return { cancelled: true };
  Guide.guard(Guide.now() <= until && app.documents.length === count, "stale");
  var active = app.activeDocument,
    docs = [],
    ids = [],
    i,
    j,
    doc,
    f,
    index,
    page,
    v,
    items = [],
    total = 0;
  // Bind to File.fsName (a full local path), not the tab title or a document index.
  for (i = 0; i < count; i++) {
    doc = app.documents[i];
    f = Guide.file(doc);
    index = -1;
    for (j = 0; j < count; j++) if (f.fsName === inputs[j].path && f.length === inputs[j].bytes) index = j;
    Guide.guard(index >= 0 && !ids[index], "studySet");
    ids[index] = true;
    docs[index] = doc;
  }
  function check(d, n) {
    Guide.guard(Guide.now() <= until && app.documents.length === count && app.activeDocument === active, "stale");
    var file = Guide.file(d);
    Guide.guard(file.fsName === inputs[n].path && file.length === inputs[n].bytes, "studySet");
  }
  for (i = 0; i < count; i++) {
    doc = docs[i];
    check(doc, i);
    Guide.guard(doc.placedItems.length === 0, "linked");
    for (j = 0; j < doc.rasterItems.length; j++) Guide.guard(doc.rasterItems[j].embedded === true, "linked");
    Guide.guard(doc.artboards.length <= 24 && doc.pageItems.length <= 5000, "limit");
    page = doc.artboards.getActiveArtboardIndex();
    v = Guide.view(doc, page);
    Guide.guard(v.width / v.height >= 2.8 && v.width / v.height <= 7, "studyBoard");
    var width = Math.floor(Math.min(1200, 7.7 * v.width));
    Guide.guard(width >= 300 && (width * v.height) / v.width >= 60, "studyBoard");
    var nodes = Guide.readTree(doc, v, until);
    total += nodes.length;
    Guide.guard(total <= 8000, "limit");
    items.push({
      index: i,
      page: page + 1,
      pages: doc.artboards.length,
      widthPt: v.width,
      heightPt: v.height,
      nodes: nodes,
      width: width
    });
  }
  // The normal export helper pins the active document and changes artboards. Here neither is allowed.
  for (i = 0; i < count; i++) {
    doc = docs[i];
    var row = items[i],
      opts = new ExportOptionsPNG24();
    check(doc, i);
    Guide.guard(doc.artboards.getActiveArtboardIndex() === row.page - 1, "stale");
    var dest = new File(folder.fsName + "/art-" + i + ".png");
    Guide.guard(folder.exists && !dest.exists && dest.parent.fsName === folder.fsName, "destination");
    opts.horizontalScale = opts.verticalScale = (row.width * 100) / row.widthPt;
    opts.artBoardClipping = true;
    opts.antiAliasing = true;
    opts.transparency = false;
    doc.exportFile(dest, ExportType.PNG24, opts);
    check(doc, i);
    Guide.guard(
      doc.artboards.getActiveArtboardIndex() === row.page - 1 && dest.exists && dest.length > 0,
      "preview"
    );
    row.bytes = dest.length;
  }
  return { boards: items };
};
