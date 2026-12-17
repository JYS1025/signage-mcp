/* Selection reader for an existing Illustrator document. No selection assignment, artboard
   activation, text conversions, export, save, close or document creation in this module. */
var Guide = {};
Guide.guard = function (ok, code) {
  if (!ok) MCP.fail(code, code);
};
Guide.now = function () {
  return new Date().getTime();
};
Guide.round = function (n) {
  Guide.guard(typeof n === "number" && isFinite(n), "geometry");
  return Math.round(n * 10000) / 10000;
};
Guide.same = function (a, b) {
  if (a === b) return true;
  if (typeof a === "number" && typeof b === "number")
    return isFinite(a) && isFinite(b) && Math.abs(a - b) < 0.0002;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  var k;
  if (a instanceof Array !== b instanceof Array) return false;
  if (a instanceof Array) {
    if (a.length !== b.length) return false;
    for (k = 0; k < a.length; k++) if (!Guide.same(a[k], b[k])) return false;
    return true;
  }
  for (k in a) if (a.hasOwnProperty(k) && (!b.hasOwnProperty(k) || !Guide.same(a[k], b[k]))) return false;
  for (k in b) if (b.hasOwnProperty(k) && !a.hasOwnProperty(k)) return false;
  return true;
};
Guide.view = function (doc, n) {
  Guide.guard(n >= 0 && n < doc.artboards.length, "board");
  var r = doc.artboards[n].artboardRect;
  var v = { left: r[0], top: r[1], width: Guide.round(r[2] - r[0]), height: Guide.round(r[1] - r[3]) };
  Guide.guard(
    v.width > 0 &&
      v.height > 0 &&
      v.width <= 16383 &&
      v.height <= 16383 &&
      (!doc.scaleFactor || doc.scaleFactor === 1),
    "board"
  );
  return v;
};
Guide.rect = function (i, v) {
  var r = i.visibleBounds;
  return {
    x: Guide.round(r[0] - v.left),
    y: Guide.round(v.top - r[1]),
    width: Guide.round(r[2] - r[0]),
    height: Guide.round(r[1] - r[3])
  };
};
Guide.contains = function (r, q, t) {
  return (
    q.x >= r.x - t && q.y >= r.y - t && q.x + q.width <= r.x + r.width + t && q.y + q.height <= r.y + r.height + t
  );
};
Guide.visible = function (item) {
  var p = item,
    depth = 0;
  while (p && p.typename !== "Document") {
    Guide.guard(++depth < 32, "layer");
    if (
      p.hidden ||
      p.locked ||
      p.visible === false ||
      p.template ||
      p.clipped ||
      p.guides ||
      p.clipping ||
      p.isIsolated ||
      p.opacity === 0
    )
      return false;
    p = p.parent;
  }
  return true;
};
Guide.simpleVector = function (item, depth) {
  Guide.guard(depth < 12 && item.editable !== false && Guide.visible(item), "layer");
  var type = item.typename,
    a,
    i;
  if (type === "PathItem") return;
  Guide.guard(type === "GroupItem" || type === "CompoundPathItem", "kind");
  a = type === "GroupItem" ? item.pageItems : item.pathItems;
  Guide.guard(a.length > 0 && a.length <= 1000, "limit");
  var direct = 0;
  for (i = 0; i < a.length; i++)
    if (a[i].parent === item) {
      direct++;
      Guide.simpleVector(a[i], depth + 1);
    }
  Guide.guard(direct > 0, "kind");
};
Guide.character = function (a) {
  var col = a.fillColor,
    stroke = a.strokeColor;
  return {
    font: a.textFont.name,
    size: Guide.round(a.size),
    tracking: a.tracking,
    fill: col ? MCP.describeColor(col) : null,
    stroke: stroke ? MCP.describeColor(stroke) : null,
    baseline: a.baselineShift || 0,
    h: a.horizontalScale || 100,
    v: a.verticalScale || 100,
    rotation: a.rotation || 0
  };
};
Guide.text = function (item) {
  var content = item.contents,
    chars = item.characters;
  Guide.guard(
    item.kind === TextType.POINTTEXT &&
      item.orientation === TextOrientation.HORIZONTAL &&
      !item.nextFrame &&
      !item.previousFrame &&
      typeof content === "string" &&
      content.length >= 1 &&
      content.length <= 80 &&
      !/[\u0000-\u001f\u007f\u2028\u2029]/.test(content) &&
      chars.length === content.length,
    "text"
  );
  var style = Guide.character(chars[0].characterAttributes);
  Guide.guard(
    style.font &&
      style.size >= 1 &&
      style.size <= 1296 &&
      typeof style.tracking === "number" &&
      isFinite(style.tracking) &&
      Math.floor(style.tracking) === style.tracking,
    "font"
  );
  for (var i = 1; i < chars.length; i++)
    Guide.guard(Guide.same(Guide.character(chars[i].characterAttributes), style), "mixed");
  return { value: content, font: String(style.font), size: style.size, tracking: style.tracking };
};
Guide.item = function (it, v) {
  Guide.guard(
    it &&
      it.typename !== "TextRange" &&
      it.typename !== "InsertionPoint" &&
      it.parent &&
      it.parent.typename === "Layer",
    "kind"
  );
  Guide.guard(it.editable === true && Guide.visible(it), "layer");
  Guide.guard(typeof it.uuid === "string" && it.uuid.length && /^[a-zA-Z0-9{}:-]+$/.test(it.uuid), "identity");
  var b = Guide.rect(it, v);
  Guide.guard(
    b.width > 0 && b.height > 0 && Guide.contains({ x: 0, y: 0, width: v.width, height: v.height }, b, 0.05),
    "outside"
  );
  var item = {
    uuid: it.uuid,
    kind: it.typename,
    label: String(it.name || "").slice(0, 128),
    layer: String(it.parent.name).slice(0, 256),
    bounds: b
  };
  if (it.typename === "TextFrame") item.text = Guide.text(it);
  else Guide.simpleVector(it, 0);
  return item;
};
Guide.file = function (doc) {
  Guide.guard(doc.saved === true && /\.ai$/i.test(doc.name) && !doc.cloudDocument, "saved");
  var f;
  try {
    f = doc.fullName;
  } catch (err) {
    Guide.guard(false, "saved");
  }
  Guide.guard(
    f &&
      f.exists &&
      !f.alias &&
      f.length > 0 &&
      f.length <= 268435456 &&
      /\.ai$/i.test(f.fsName) &&
      !/^[/\\]{2}/.test(f.fsName),
    "saved"
  );
  return f;
};
Guide.capture = function () {
  Guide.guard(parseFloat(app.version) >= 24, "version");
  Guide.guard(app.documents.length, "document");
  var d = app.activeDocument,
    f = Guide.file(d);
  Guide.guard(!d.placedItems.length, "linked");
  for (var r = 0; r < d.rasterItems.length; r++) Guide.guard(d.rasterItems[r].embedded === true, "linked");
  var selected = d.selection;
  Guide.guard(
    selected &&
      selected.length >= 1 &&
      selected.length <= 4 &&
      selected.typename !== "TextRange" &&
      selected.typename !== "InsertionPoint",
    "selection"
  );
  Guide.guard(d.pageItems.length <= 5000, "limit");
  var n = d.artboards.getActiveArtboardIndex(),
    v = Guide.view(d, n),
    items = [],
    seen = {};
  for (var k = 0; k < selected.length; k++) {
    var info = Guide.item(selected[k], v);
    Guide.guard(!seen["$" + info.uuid], "identity");
    seen["$" + info.uuid] = true;
    items.push(info);
  }
  // Keep labels stable even when Illustrator returns a different selection order.
  items.sort(function (a, b) {
    return a.bounds.x - b.bounds.x || a.bounds.y - b.bounds.y || (a.uuid < b.uuid ? -1 : 1);
  });
  return {
    path: f.fsName,
    name: String(d.name),
    bytes: f.length,
    modified: f.modified.getTime(),
    count: app.documents.length,
    layers: d.layers.length,
    objects: d.pageItems.length,
    boards: d.artboards.length,
    artboard: n,
    width: v.width,
    height: v.height,
    mode: d.documentColorSpace === DocumentColorSpace.CMYK ? "CMYK" : "RGB",
    version: String(app.version),
    selected: items
  };
};
