/* Signage Agent - controlled dental proof. Generated from verified data only.
MIT License

Copyright (c) 2026 AXCEL BLADE

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

*/
(function () {
var MCP = MCP || {};
MCP.ops = {};
MCP.warnings = [];
MCP.quote = function (s) {
  var out = '"';
  for (var i = 0; i < s.length; i++) {
    var c = s.charAt(i), code = s.charCodeAt(i);
    if (c === '"') out += '\\"';
    else if (c === "\\") out += "\\\\";
    else if (c === "\n") out += "\\n";
    else if (c === "\r") out += "\\r";
    else if (c === "\t") out += "\\t";
    else if (code < 32 || code > 126) {
      var h = code.toString(16);
      while (h.length < 4) h = "0" + h;
      out += "\\u" + h;
    } else out += c;
  }
  return out + '"';
};
MCP.stringify = function (v) {
  if (v === null || v === undefined) return "null";
  var t = typeof v;
  if (t === "number") return isFinite(v) ? String(Math.round(v * 10000) / 10000) : "null";
  if (t === "boolean") return v ? "true" : "false";
  if (t === "string") return MCP.quote(v);
  if (v instanceof Array) {
    var parts = [];
    for (var i = 0; i < v.length; i++) parts.push(MCP.stringify(v[i]));
    return "[" + parts.join(",") + "]";
  }
  if (t === "object") {
    var props = [];
    for (var k in v) {
      if (v.hasOwnProperty(k) && typeof v[k] !== "function" && v[k] !== undefined) {
        props.push(MCP.quote(k) + ":" + MCP.stringify(v[k]));
      }
    }
    return "{" + props.join(",") + "}";
  }
  return MCP.quote(String(v));
};
MCP.fail = function (code, message, details) {
  var e = new Error(message);
  e.mcpCode = code;
  e.mcpDetails = details;
  throw e;
};
MCP.warn = function (msg) {
  MCP.warnings.push(msg);
};
MCP.doc = function () {
  if (app.documents.length === 0) MCP.fail("NO_ACTIVE_DOCUMENT", "No document is open in Illustrator.");
  /* The pinned reference comes from app.documents; activeDocument can be stale right after activate(). */
  return MCP.pinned || app.activeDocument;
};
MCP.useArtboard = function (doc, index) {
  app.coordinateSystem = CoordinateSystem.ARTBOARDCOORDINATESYSTEM;
  var i = index === undefined || index === null ? doc.artboards.getActiveArtboardIndex() : index;
  if (i < 0 || i >= doc.artboards.length) MCP.fail("VALIDATION_ERROR", "Artboard index " + i + " does not exist.");
  doc.artboards.setActiveArtboardIndex(i);
  return i;
};
MCP.hexToRgb = function (hex) {
  var h = hex.replace("#", "");
  if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
  return { r: parseInt(h.substr(0, 2), 16), g: parseInt(h.substr(2, 2), 16), b: parseInt(h.substr(4, 2), 16) };
};
MCP.toHex = function (r, g, b) {
  function c(v) {
    var s = Math.max(0, Math.min(255, Math.round(v))).toString(16);
    return s.length === 1 ? "0" + s : s;
  }
  return ("#" + c(r) + c(g) + c(b)).toUpperCase();
};
MCP.color = function (spec) {
  if (!spec || spec === "none") return new NoColor();
  var doc = app.documents.length ? app.activeDocument : null;
  var isCmyk = doc && doc.documentColorSpace === DocumentColorSpace.CMYK;
  if (isCmyk) {
    var k = new CMYKColor();
    var cm = spec.cmyk;
    if (!cm) {
      var rgb0 = MCP.hexToRgb(spec.hex);
      var rr = rgb0.r / 255, gg = rgb0.g / 255, bb = rgb0.b / 255;
      var kk = 1 - Math.max(rr, gg, bb);
      cm = kk >= 1 ? { c: 0, m: 0, y: 0, k: 100 } : {
        c: ((1 - rr - kk) / (1 - kk)) * 100, m: ((1 - gg - kk) / (1 - kk)) * 100,
        y: ((1 - bb - kk) / (1 - kk)) * 100, k: kk * 100 };
    }
    k.cyan = cm.c; k.magenta = cm.m; k.yellow = cm.y; k.black = cm.k;
    return k;
  }
  var rgb = MCP.hexToRgb(spec.hex);
  var c = new RGBColor();
  c.red = rgb.r; c.green = rgb.g; c.blue = rgb.b;
  return c;
};
MCP.describeColor = function (col) {
  if (!col) return null;
  switch (col.typename) {
    case "RGBColor": return { type: "rgb", hex: MCP.toHex(col.red, col.green, col.blue) };
    case "CMYKColor": {
      var k = col.black / 100;
      return { type: "cmyk", c: col.cyan, m: col.magenta, y: col.yellow, k: col.black,
        hex: MCP.toHex(255 * (1 - col.cyan / 100) * (1 - k), 255 * (1 - col.magenta / 100) * (1 - k), 255 * (1 - col.yellow / 100) * (1 - k)) };
    }
    case "GrayColor": { var v = 255 * (1 - col.gray / 100); return { type: "gray", hex: MCP.toHex(v, v, v) }; }
    case "SpotColor": { var d = MCP.describeColor(col.spot.color); if (d) d.spot = col.spot.name; return d; }
    case "GradientColor": return { type: "gradient", name: col.gradient.name };
    case "PatternColor": return { type: "pattern", name: col.pattern.name };
    case "NoColor": return null;
  }
  return { type: col.typename };
};
MCP.gradientColor = function (spec) {
  var doc = MCP.doc();
  var g = doc.gradients.add();
  g.name = spec.name || ("MCP Gradient " + doc.gradients.length);
  g.type = spec.type === "radial" ? GradientType.RADIAL : GradientType.LINEAR;
  var stops = spec.stops;
  while (g.gradientStops.length < stops.length) g.gradientStops.add();
  for (var i = 0; i < stops.length; i++) {
    var st = g.gradientStops[i];
    st.color = MCP.color(stops[i].color);
    st.rampPoint = stops[i].position;
    if (stops[i].opacity !== undefined) {
      try { st.opacity = stops[i].opacity; } catch (e) { MCP.warn("Gradient stop opacity not supported by this Illustrator version."); }
    }
  }
  var gc = new GradientColor();
  gc.gradient = g;
  return gc;
};
MCP.applyFill = function (item, spec) {
  if (spec === undefined) return;
  if (item.typename === "TextFrame") {
    item.textRange.characterAttributes.fillColor = MCP.color(spec);
    return;
  }
  if (item.typename === "GroupItem" || item.typename === "CompoundPathItem") {
    var paths = item.typename === "GroupItem" ? item.pageItems : item.pathItems;
    for (var i = 0; i < paths.length; i++) MCP.applyFill(paths[i], spec);
    return;
  }
  if (item.typename !== "PathItem") MCP.fail("UNSUPPORTED_OPERATION", "Item " + item.typename + " has no fill.");
  if (spec && spec.stops) {
    item.filled = true;
    item.fillColor = MCP.gradientColor(spec);
    if (spec.angle && spec.type !== "radial") item.rotate(spec.angle, false, false, true, false, Transformation.CENTER);
  } else if (!spec || spec === "none") {
    item.filled = false;
  } else {
    item.filled = true;
    item.fillColor = MCP.color(spec);
  }
};
MCP.applyStroke = function (item, spec) {
  if (spec === undefined) return;
  if (item.typename === "TextFrame") {
    var ca = item.textRange.characterAttributes;
    if (!spec || spec === "none") { ca.strokeColor = new NoColor(); return; }
    ca.strokeColor = MCP.color(spec.color);
    if (spec.width !== undefined) ca.strokeWeight = spec.width;
    return;
  }
  if (item.typename === "GroupItem" || item.typename === "CompoundPathItem") {
    var paths = item.typename === "GroupItem" ? item.pageItems : item.pathItems;
    for (var i = 0; i < paths.length; i++) MCP.applyStroke(paths[i], spec);
    return;
  }
  if (item.typename !== "PathItem") MCP.fail("UNSUPPORTED_OPERATION", "Item " + item.typename + " has no stroke.");
  if (!spec || spec === "none") { item.stroked = false; return; }
  item.stroked = true;
  if (spec.color) item.strokeColor = MCP.color(spec.color);
  if (spec.width !== undefined) item.strokeWidth = spec.width;
  if (spec.dashes) item.strokeDashes = spec.dashes;
  if (spec.cap) item.strokeCap = { butt: StrokeCap.BUTTENDCAP, round: StrokeCap.ROUNDENDCAP, square: StrokeCap.PROJECTINGENDCAP }[spec.cap];
  if (spec.join) item.strokeJoin = { miter: StrokeJoin.MITERENDJOIN, round: StrokeJoin.ROUNDENDJOIN, bevel: StrokeJoin.BEVELENDJOIN }[spec.join];
};
MCP.BLEND = {
  normal: "NORMAL", multiply: "MULTIPLY", screen: "SCREEN", overlay: "OVERLAY", darken: "DARKEN",
  lighten: "LIGHTEN", colorDodge: "COLORDODGE", colorBurn: "COLORBURN", hardLight: "HARDLIGHT",
  softLight: "SOFTLIGHT", difference: "DIFFERENCE", exclusion: "EXCLUSION", hue: "HUE",
  saturation: "SATURATIONBLEND", color: "COLORBLEND", luminosity: "LUMINOSITY"
};
MCP.applyBlend = function (item, mode) {
  if (!mode) return;
  var key = MCP.BLEND[mode];
  if (!key) MCP.fail("VALIDATION_ERROR", "Unknown blend mode " + mode);
  item.blendingMode = BlendModes[key];
};
MCP.box = function (b) {
  return { x: b[0], y: -b[1], width: b[2] - b[0], height: b[1] - b[3] };
};
MCP.moveTo = function (item, x, y) {
  var gb = item.geometricBounds;
  item.translate(x - gb[0], -y - gb[1]);
};
MCP.layerOf = function (item) {
  var p = item.parent;
  while (p && p.typename !== "Layer") p = p.parent;
  return p;
};
MCP.findLayer = function (doc, name, create) {
  for (var i = 0; i < doc.layers.length; i++) if (doc.layers[i].name === name) return doc.layers[i];
  if (create) { var l = doc.layers.add(); l.name = name; return l; }
  MCP.fail("OBJECT_NOT_FOUND", "Layer not found: " + name);
};
MCP.find = function (doc, ref) {
  if (ref === "selection") {
    if (!doc.selection || doc.selection.length === 0) MCP.fail("OBJECT_NOT_FOUND", "Selection is empty.");
    var sel = [];
    for (var s = 0; s < doc.selection.length; s++) sel.push(doc.selection[s]);
    return sel;
  }
  var items = ref.layer ? MCP.findLayer(doc, ref.layer, false).pageItems : doc.pageItems;
  var found = [];
  for (var i = 0; i < items.length; i++) {
    var it = items[i];
    if (ref.uuid) { try { if (it.uuid === ref.uuid) found.push(it); } catch (e) { /* uuid needs Illustrator 2020+ */ } }
    else if (ref.name !== undefined && it.name === ref.name) found.push(it);
    else if (ref.index !== undefined && i === ref.index && ref.name === undefined) found.push(it);
  }
  if (found.length === 0) MCP.fail("OBJECT_NOT_FOUND", "No object matches " + MCP.stringify(ref));
  return found;
};
MCP.info = function (item, deep) {
  var o = { name: item.name, type: item.typename };
  try { o.uuid = item.uuid; } catch (e) { /* pre-2020 */ }
  var layer = MCP.layerOf(item);
  if (layer) o.layer = layer.name;
  try {
    o.bounds = MCP.box(item.geometricBounds);
    o.visibleBounds = MCP.box(item.visibleBounds);
  } catch (e2) { /* some items have no bounds */ }
  o.locked = item.locked; o.hidden = item.hidden;
  try { o.opacity = item.opacity; } catch (e3) { /* n/a */ }
  try { o.zOrder = item.absoluteZOrderPosition; } catch (e4) { /* n/a */ }
  if (item.typename === "PathItem") {
    o.fill = item.filled ? MCP.describeColor(item.fillColor) : null;
    o.stroke = item.stroked ? { color: MCP.describeColor(item.strokeColor), width: item.strokeWidth } : null;
    o.closed = item.closed; o.pointCount = item.pathPoints.length; o.clipping = item.clipping;
  } else if (item.typename === "TextFrame") {
    o.contents = item.contents;
    o.textKind = String(item.kind);
    /* An empty frame has no characters to read attributes from. */
    if (item.characters.length > 0) {
      var ca = item.textRange.characterAttributes;
      try { o.font = ca.textFont.name; o.fontFamily = ca.textFont.family; o.fontStyle = ca.textFont.style; } catch (e5) { o.font = null; }
      o.fontSize = ca.size; o.tracking = ca.tracking;
      o.leading = ca.autoLeading ? null : ca.leading;
      o.fill = MCP.describeColor(ca.fillColor);
    }
    try { o.justification = String(item.textRange.paragraphAttributes.justification); } catch (e6) { /* n/a */ }
  } else if (item.typename === "PlacedItem") {
    try { o.file = item.file.fsName; o.linkExists = item.file.exists; } catch (e7) { o.file = null; o.linkExists = false; }
  } else if (item.typename === "RasterItem") {
    o.embedded = item.embedded;
  } else if (item.typename === "GroupItem") {
    o.clipped = item.clipped; o.childCount = item.pageItems.length;
    if (deep) { o.children = []; for (var i = 0; i < item.pageItems.length; i++) o.children.push(MCP.info(item.pageItems[i], deep)); }
  }
  return o;
};
MCP.style = function (item, a) {
  if (a.name !== undefined) item.name = a.name;
  if (a.fill !== undefined) MCP.applyFill(item, a.fill);
  if (a.stroke !== undefined) MCP.applyStroke(item, a.stroke);
  if (a.opacity !== undefined) item.opacity = a.opacity;
  if (a.blendMode) MCP.applyBlend(item, a.blendMode);
  if (a.rotation) item.rotate(a.rotation);
  if (a.effects) for (var i = 0; i < a.effects.length; i++) MCP.applyEffectSpec(item, a.effects[i]);
  if (a.locked !== undefined) item.locked = a.locked;
  if (a.hidden !== undefined) item.hidden = a.hidden;
};
MCP.targetLayer = function (doc, name) {
  if (!name) return doc.activeLayer;
  var l = MCP.findLayer(doc, name, true);
  if (l.locked) MCP.fail("VALIDATION_ERROR", "Layer is locked: " + name);
  return l;
};
MCP.writeResult = function (path, text) {
  if (!path) return;
  var f = new File(path);
  f.encoding = "UTF-8";
  f.open("w");
  f.write(text);
  f.close();
};
MCP.pinDocument = function (name) {
  for (var i = 0; i < app.documents.length; i++) {
    if (app.documents[i].name === name) {
      /* activate() on the already-active document leaves its item collections stale (Illustrator 2026). */
      if (app.activeDocument.name !== name) app.documents[i].activate();
      MCP.pinned = app.documents[i];
      return;
    }
  }
  if (app.documents.length) MCP.warn("Document '" + name + "' is no longer open; using the active document '" + app.activeDocument.name + "'.");
};
MCP.isOpen = function (doc) {
  try { return !!doc.name; } catch (e) { return false; }
};
MCP.main = function (command, resultPath) {
  var out;
  var prevInteraction = app.userInteractionLevel;
  try {
    app.userInteractionLevel = UserInteractionLevel.DONTDISPLAYALERTS;
    var fn = MCP.ops[command.op];
    if (!fn) MCP.fail("UNSUPPORTED_OPERATION", "Operation is not allowlisted: " + command.op);
    try { app.redraw(); } catch (eR) { /* no window */ }
    MCP.pinned = null; /* the engine keeps MCP between calls; never reuse a previous call's document */
    if (command.doc) MCP.pinDocument(command.doc);
    var data = fn(command.args || {});
    out = { ok: true, data: data === undefined ? null : data, warnings: MCP.warnings };
  } catch (e) {
    out = { ok: false, error: { code: e.mcpCode || "ILLUSTRATOR_SCRIPT_ERROR", message: String(e.message || e),
      line: e.line, details: e.mcpDetails }, warnings: MCP.warnings };
  }
  try { if (app.documents.length) out.document = MCP.pinned && MCP.isOpen(MCP.pinned) ? MCP.pinned.name : app.activeDocument.name; } catch (e3) { /* no document */ }
  try { app.userInteractionLevel = prevInteraction; } catch (e2) { /* ignore */ }
  var text = MCP.stringify(out);
  MCP.writeResult(resultPath, text);
  return text;
};
MCP.docInfo = function (doc) {
  var abs = [];
  for (var i = 0; i < doc.artboards.length; i++) {
    var r = doc.artboards[i].artboardRect; /* document coordinates, y up */
    abs.push({ index: i, name: doc.artboards[i].name, width: r[2] - r[0], height: r[1] - r[3],
      left: r[0], top: r[1], active: i === doc.artboards.getActiveArtboardIndex() });
  }
  /* A never-saved document reports saved=true while empty and a fullName relative to
     Illustrator's install folder, so only trust a fullName that exists on disk. */
  var path = null;
  try { if (doc.fullName && doc.fullName.exists) path = doc.fullName.fsName; } catch (e) { path = null; }
  return {
    name: doc.name, path: path, saved: path !== null && doc.saved,
    colorMode: doc.documentColorSpace === DocumentColorSpace.CMYK ? "CMYK" : "RGB",
    rulerUnits: String(doc.rulerUnits), artboards: abs,
    layerCount: doc.layers.length, pageItemCount: doc.pageItems.length,
    swatchCount: doc.swatches.length, symbolCount: doc.symbols.length,
    placedItemCount: doc.placedItems.length, rasterItemCount: doc.rasterItems.length,
    textFrameCount: doc.textFrames.length
  };
};
MCP.ops.save_document_as = function (a) {
  var doc = MCP.doc();
  var opts = new IllustratorSaveOptions();
  opts.pdfCompatible = a.pdfCompatible !== false;
  opts.embedICCProfile = !!a.embedICCProfile;
  opts.embedLinkedFiles = !!a.embedLinkedFiles;
  opts.fontSubsetThreshold = 100;
  doc.saveAs(new File(a.path), opts);
  var f = new File(a.path);
  if (!f.exists) MCP.fail("ILLUSTRATOR_SCRIPT_ERROR", "Illustrator reported no error but the file was not written: " + a.path);
  return MCP.docInfo(doc);
};
MCP.prep = function (a) {
  var doc = MCP.doc();
  MCP.useArtboard(doc, a.artboard);
  return { doc: doc, layer: MCP.targetLayer(doc, a.layer) };
};
MCP.finish = function (item, a) {
  if (a.fill === undefined && item.typename === "PathItem" && item.closed) a.fill = { hex: "#808080" };
  MCP.style(item, a);
  return MCP.info(item);
};
MCP.ops.draw_rectangle = function (a) {
  var c = MCP.prep(a);
  var item = a.cornerRadius
    ? c.layer.pathItems.roundedRectangle(-a.y, a.x, a.width, a.height, a.cornerRadius, a.cornerRadius)
    : c.layer.pathItems.rectangle(-a.y, a.x, a.width, a.height);
  return MCP.finish(item, a);
};
MCP.buildPath = function (container, points, closed) {
  var p = container.pathItems.add();
  for (var i = 0; i < points.length; i++) {
    var pt = points[i];
    var pp = p.pathPoints.add();
    pp.anchor = [pt.x, -pt.y];
    pp.leftDirection = pt["in"] ? [pt["in"][0], -pt["in"][1]] : [pt.x, -pt.y];
    pp.rightDirection = pt.out ? [pt.out[0], -pt.out[1]] : [pt.x, -pt.y];
    pp.pointType = pt.corner || (!pt["in"] && !pt.out) ? PointType.CORNER : PointType.SMOOTH;
  }
  p.closed = !!closed;
  return p;
};
MCP.ops.draw_pen_path = function (a) {
  var c = MCP.prep(a);
  if (!a.points || a.points.length < 2) MCP.fail("VALIDATION_ERROR", "A path needs at least 2 points.");
  var p = MCP.buildPath(c.layer, a.points, a.closed);
  if (!a.closed && a.fill === undefined) { p.filled = false; if (a.stroke === undefined) a.stroke = { color: { hex: "#000000" }, width: 1 }; }
  return MCP.finish(p, a);
};
MCP.WEIGHT_STYLES = {
  thin: ["Thin", "Hairline", "ExtraLight", "UltraLight"], light: ["Light"], regular: ["Regular", "Roman", "Book", "Normal"],
  medium: ["Medium"], semibold: ["SemiBold", "Semibold", "DemiBold", "Demi"], bold: ["Bold"],
  extrabold: ["ExtraBold", "Extra Bold", "Heavy"], black: ["Black", "Heavy", "Ultra"]
};
MCP.findFont = function (name) {
  try { return app.textFonts.getByName(name); } catch (e) { /* fall through */ }
  var familyMatch = null;
  var lower = name.toLowerCase();
  for (var i = 0; i < app.textFonts.length; i++) {
    var f = app.textFonts[i];
    var full = (f.family + " " + f.style).toLowerCase();
    if (full === lower || f.name.toLowerCase() === lower) return f;
    if (!familyMatch && f.family.toLowerCase() === lower) familyMatch = f;
    if (f.family.toLowerCase() === lower && /^(regular|roman|book)$/i.test(f.style)) familyMatch = f;
  }
  return familyMatch;
};
MCP.resolveFont = function (candidates) {
  if (!candidates) return null;
  if (!(candidates instanceof Array)) candidates = [candidates];
  for (var i = 0; i < candidates.length; i++) {
    var f = MCP.findFont(candidates[i]);
    if (f) {
      if (i > 0) MCP.warn("Font '" + candidates[0] + "' unavailable; used fallback '" + f.name + "'.");
      return f;
    }
  }
  MCP.warn("None of the fonts [" + candidates.join(", ") + "] are installed; Illustrator default font kept.");
  return null;
};
MCP.fontForWeight = function (family, weight) {
  var styles = MCP.WEIGHT_STYLES[weight];
  if (!styles) MCP.fail("VALIDATION_ERROR", "Unknown weight " + weight);
  for (var s = 0; s < styles.length; s++) {
    for (var i = 0; i < app.textFonts.length; i++) {
      var f = app.textFonts[i];
      if (f.family === family && f.style.replace(/\s/g, "").toLowerCase() === styles[s].replace(/\s/g, "").toLowerCase()) return f;
    }
  }
  return null;
};
MCP.JUSTIFY = { left: "LEFT", center: "CENTER", right: "RIGHT", justify: "FULLJUSTIFYLASTLINELEFT", justifyAll: "FULLJUSTIFY" };
MCP.styleText = function (range, a) {
  var ca = range.characterAttributes;
  if (a.font) { var f = MCP.resolveFont(a.font); if (f) ca.textFont = f; }
  if (a.fontSize) ca.size = a.fontSize;
  if (a.weight) {
    var fam = ca.textFont.family;
    var wf = MCP.fontForWeight(fam, a.weight);
    if (wf) ca.textFont = wf; else MCP.warn("Family '" + fam + "' has no '" + a.weight + "' style installed.");
  }
  if (a.color) ca.fillColor = MCP.color(a.color);
  if (a.tracking !== undefined) ca.tracking = a.tracking;
  if (a.leading !== undefined) { ca.autoLeading = false; ca.leading = a.leading; }
  if (a.align) range.paragraphAttributes.justification = Justification[MCP.JUSTIFY[a.align]];
  if (a.caps === "all") ca.capitalization = FontCapsOption.ALLCAPS;
};
MCP.ops.add_text = function (a) {
  var doc = MCP.doc();
  MCP.useArtboard(doc, a.artboard);
  var layer = MCP.targetLayer(doc, a.layer);
  var tf;
  if (a.width && a.height) {
    var box = layer.pathItems.rectangle(-a.y, a.x, a.width, a.height);
    tf = layer.textFrames.areaText(box);
  } else {
    tf = layer.textFrames.add();
  }
  tf.contents = a.content;
  if (a.color === undefined) a.color = { hex: "#000000" };
  MCP.styleText(tf.textRange, a);
  if (!(a.width && a.height)) {
    /* Point text: align bounds to x/y. For centered/right text x is the anchor line. */
    var b = MCP.box(tf.geometricBounds);
    var anchorX = a.align === "center" ? a.x - b.width / 2 : a.align === "right" ? a.x - b.width : a.x;
    MCP.moveTo(tf, anchorX, a.y);
  }
  if (a.name) tf.name = a.name;
  MCP.style(tf, { opacity: a.opacity, blendMode: a.blendMode, rotation: a.rotation, effects: a.effects });
  return MCP.info(tf);
};
MCP.applyEffectSpec = function (item, e) {
  if (typeof item.applyEffect !== "function") {
    MCP.fail("UNSUPPORTED_OPERATION", "This Illustrator version does not expose PageItem.applyEffect.");
  }
  var xml;
  if (e.type === "shadow") {
    xml = '<LiveEffect name="Adobe Drop Shadow"><Dict data="R horz ' + (e.offsetX || 4) + " R vert " + (e.offsetY || 4) +
      " R blur " + (e.blur || 5) + " R opac " + (e.opacity === undefined ? 0.5 : e.opacity) +
      ' I blnd 1 B usePSLBlur 1 I csrc 0 R dark 100 "/></LiveEffect>';
  } else if (e.type === "blur") {
    xml = '<LiveEffect name="Adobe PSL Gaussian Blur"><Dict data="R blur ' + (e.radius || 5) + ' "/></LiveEffect>';
  } else if (e.type === "innerGlow" || e.type === "outerGlow") {
    xml = '<LiveEffect name="Adobe ' + (e.type === "innerGlow" ? "Inner" : "Outer") + ' Glow"><Dict data="R blur ' +
      (e.radius || 8) + " R opac " + (e.opacity === undefined ? 0.75 : e.opacity) + ' I mode 2 "/></LiveEffect>';
  } else MCP.fail("VALIDATION_ERROR", "Unknown effect " + e.type);
  item.applyEffect(xml);
};
MCP.verifyWritten = function (path) {
  var f = new File(path);
  if (!f.exists) MCP.fail("ILLUSTRATOR_SCRIPT_ERROR", "Export reported no error but no file exists at " + path);
  return { path: f.fsName, bytes: f.length };
};
MCP.rasterExport = function (a, kind) {
  var doc = MCP.doc();
  var indexes = a.artboards && a.artboards.length ? a.artboards : [doc.artboards.getActiveArtboardIndex()];
  var files = [], wasSaved = doc.saved;
  for (var i = 0; i < indexes.length; i++) {
    doc.artboards.setActiveArtboardIndex(indexes[i]);
    var path = indexes.length > 1 ? a.path.replace(/(\.\w+)$/, "-" + (indexes[i] + 1) + "$1") : a.path;
    var opts, type;
    var r = doc.artboards[indexes[i]].artboardRect;
    var scale = a.width ? (a.width / (r[2] - r[0])) * 100 : ((a.ppi || 72) / 72) * 100;
    if (kind === "png") {
      opts = new ExportOptionsPNG24();
      opts.transparency = a.transparent !== false;
      type = ExportType.PNG24;
    } else {
      opts = new ExportOptionsJPEG();
      opts.qualitySetting = a.quality || 85;
      type = ExportType.JPEG;
    }
    opts.antiAliasing = a.antiAliasing !== false;
    opts.artBoardClipping = true;
    opts.horizontalScale = scale;
    opts.verticalScale = scale;
    if (scale > 776) MCP.fail("VALIDATION_ERROR", "Scale " + Math.round(scale) + "% exceeds Illustrator's 776% export limit.");
    doc.exportFile(new File(path), type, opts);
    files.push(MCP.verifyWritten(path));
  }
  /* Raster export changes no artwork, but Illustrator marks the document dirty, which would
     then block export_pdf/export_eps ("save first"). */
  if (wasSaved && !doc.saved) { try { doc.saved = true; } catch (e) { /* read-only in some versions */ } }
  return { files: files, scalePercent: scale };
};
MCP.ops.export_png = function (a) { return MCP.rasterExport(a, "png"); };
MCP.buildElement = function (doc, el) {
  var a = el;
  a.layer = el.layer;
  var info;
  switch (el.type) {
    case "rect": info = MCP.ops.draw_rectangle(a); break;
    case "ellipse": info = MCP.ops.draw_ellipse(a); break;
    case "polygon": info = MCP.ops.draw_polygon(a); break;
    case "star": info = MCP.ops.draw_star(a); break;
    case "line": info = MCP.ops.draw_line(a); break;
    case "path": info = MCP.ops.draw_pen_path(a); break;
    case "text": info = MCP.ops.add_text(a); break;
    case "image": info = MCP.ops.place_image(a); break;
    default: MCP.fail("UNSUPPORTED_OPERATION", "Unknown element type " + el.type);
  }
  return info;
};
MCP.ops.execute_plan = function (a) {
  var doc;
  if (a.newDocument) doc = app.documents.add(a.colorMode === "CMYK" ? DocumentColorSpace.CMYK : DocumentColorSpace.RGB, a.width, a.height);
  else doc = MCP.doc();
  /* Pin the target so helpers that call MCP.doc() draw here, not into the previously pinned document. */
  MCP.pinned = doc;
  MCP.useArtboard(doc, 0);
  if (!a.newDocument) {
    var r = doc.artboards[0].artboardRect;
    if (Math.abs((r[2] - r[0]) - a.width) > 0.5 || Math.abs((r[1] - r[3]) - a.height) > 0.5) {
      doc.artboards[0].artboardRect = [r[0], r[1], r[0] + a.width, r[1] - a.height];
    }
  }
  if (a.artboardName) doc.artboards[0].name = a.artboardName;

  /* Layers in plan order are top-to-bottom; the default "Layer 1" is reused for the first. */
  var created = [];
  for (var i = a.layers.length - 1; i >= 0; i--) {
    var existing = null;
    for (var j = 0; j < doc.layers.length; j++) if (doc.layers[j].name === a.layers[i]) existing = doc.layers[j];
    if (!existing) {
      if (a.newDocument && doc.layers.length === 1 && doc.layers[0].pageItems.length === 0 && created.length === 0 && doc.layers[0].name === "Layer 1") {
        existing = doc.layers[0];
        existing.name = a.layers[i];
      } else {
        existing = doc.layers.add();
        existing.name = a.layers[i];
      }
    }
    existing.zOrder(ZOrderMethod.BRINGTOFRONT);
    created.push(existing.name);
  }

  /* Elements are given bottom-to-top (z-order ascending); each new item lands on top of its layer. */
  var built = [], failed = [];
  for (var e = 0; e < a.elements.length; e++) {
    try {
      built.push(MCP.buildElement(doc, a.elements[e]));
    } catch (err) {
      failed.push({ name: a.elements[e].name, code: err.mcpCode || "ILLUSTRATOR_SCRIPT_ERROR", message: String(err.message || err) });
      if (a.stopOnError) break;
    }
  }
  for (var s = 0; s < (a.swatches || []).length; s++) {
    try { var sw = doc.swatches.add(); sw.name = a.swatches[s].name; sw.color = MCP.color(a.swatches[s].color); } catch (e2) { MCP.warn("Swatch failed: " + a.swatches[s].name); }
  }
  for (var l = 0; l < (a.lockLayers || []).length; l++) {
    try { MCP.findLayer(doc, a.lockLayers[l], false).locked = true; } catch (e3) { /* ignore */ }
  }
  return { document: MCP.docInfo(doc), layers: created, built: built, failed: failed };
};
MCP.imageInfo = function (it) {
  var o = MCP.info(it);
  if (it.typename === "PlacedItem") {
    o.kind = "linked";
    try { o.file = it.file.fsName; o.linkExists = it.file.exists; } catch (e) { o.file = null; o.linkExists = false; }
  } else {
    o.kind = it.embedded ? "embedded" : "raster";
    try { o.pixelWidth = it.boundingBox[2] - it.boundingBox[0]; o.pixelHeight = it.boundingBox[1] - it.boundingBox[3]; } catch (e2) { /* n/a */ }
    try { o.channels = it.channels; o.bitsPerChannel = it.bitsPerChannel; o.colorants = it.colorants; } catch (e3) { /* n/a */ }
  }
  /* Effective resolution: native pixels (72 ppi base) over placed size. */
  try {
    var bb = it.boundingBox, gb = it.geometricBounds;
    var nativeW = bb[2] - bb[0], placedW = gb[2] - gb[0];
    if (placedW > 0 && nativeW > 0) o.effectivePpi = Math.round((nativeW / placedW) * 72);
  } catch (e4) { /* n/a */ }
  o.isVector = false;
  return o;
};
MCP.JUSTIFY = { left: "LEFT", center: "CENTER", right: "RIGHT", justify: "FULLJUSTIFYLASTLINELEFT", justifyAll: "FULLJUSTIFY" };
MCP.overflows = function (tf) {
  try {
    if (tf.kind !== TextType.AREATEXT) return false;
    var shown = 0;
    for (var i = 0; i < tf.lines.length; i++) shown += tf.lines[i].characters.length;
    return shown < tf.characters.length;
  } catch (e) { return null; }
};
MCP.isStray = function (p) {
  if (p.pathPoints.length < 2) return true;
  try { return p.length < 0.001 && Math.abs(p.area) < 0.001; } catch (e) { return false; }
};
MCP.colorKind = function (c) { try { return c.typename; } catch (e) { return null; } };
MCP.ops.preflight_document = function (a) {
  var doc = MCP.doc();
  var cmyk = doc.documentColorSpace === DocumentColorSpace.CMYK;
  var issues = [];
  var add = function (severity, code, message, item) {
    var nm = null;
    try { nm = item ? (item.name || item.typename) : null; } catch (e) { nm = null; }
    issues.push({ severity: severity, code: code, message: message, object: nm });
  };
  var minText = a.minTextSize || 6, minStroke = a.minStrokeWidth || 0.25, minPpi = a.minPpi || 300;
  if (a.forPrint && !cmyk) add("error", "RGB_DOCUMENT", "Document is RGB; commercial print expects CMYK.");

  var limit = a.limit || 20000, scanned = 0;
  var paths = doc.pathItems;
  for (var i = 0; i < paths.length && scanned < limit; i++, scanned++) {
    var p = paths[i];
    try {
      if (p.guides || p.clipping) continue;
      if (MCP.isStray(p)) { add("warning", "STRAY_POINT", "Stray point: zero-length path (invisible, prints nothing).", p); continue; }
      if (!p.filled && !p.stroked) add("info", "UNPAINTED_PATH", "Path has no fill and no stroke.", p);
      if (p.stroked && p.strokeWidth > 0 && p.strokeWidth < minStroke) add("warning", "HAIRLINE", "Stroke " + p.strokeWidth + " pt is below " + minStroke + " pt and may not print.", p);
      if (a.forPrint && cmyk) {
        if (p.filled && MCP.colorKind(p.fillColor) === "RGBColor") add("warning", "RGB_COLOR", "RGB fill in a CMYK document.", p);
        if (p.stroked && MCP.colorKind(p.strokeColor) === "RGBColor") add("warning", "RGB_COLOR", "RGB stroke in a CMYK document.", p);
      }
    } catch (e) { /* skip unreadable items */ }
  }
  var missingFonts = {};
  for (var t = 0; t < doc.textFrames.length; t++) {
    var tf = doc.textFrames[t];
    try {
      if (tf.contents === "") { add("info", "EMPTY_TEXT", "Empty text frame.", tf); continue; }
      var size = tf.textRange.characterAttributes.size;
      if (size < minText) add("warning", "SMALL_TEXT", "Text size " + Math.round(size * 10) / 10 + " pt is below " + minText + " pt.", tf);
      if (MCP.overflows(tf)) add("error", "OVERSET_TEXT", "Area text overflows its frame; some text is hidden.", tf);
    } catch (e2) { /* n/a */ }
    try { var fn = tf.textRange.characterAttributes.textFont.name; if (!MCP.findFont(fn)) missingFonts[fn] = 1; } catch (e3) { add("error", "MISSING_FONT", "Text uses a font that is not available.", tf); }
  }
  for (var mf in missingFonts) if (missingFonts.hasOwnProperty(mf)) add("error", "MISSING_FONT", "Font not installed: " + mf);
  for (var k = 0; k < doc.placedItems.length; k++) {
    var pl = doc.placedItems[k];
    try { if (!pl.file.exists) add("error", "MISSING_LINK", "Linked file is missing.", pl); } catch (e4) { add("error", "MISSING_LINK", "Linked file is missing.", pl); }
    try { var inf = MCP.imageInfo(pl); if (inf.effectivePpi && a.forPrint && inf.effectivePpi < minPpi) add("warning", "LOW_RESOLUTION", "Effective " + inf.effectivePpi + " ppi (< " + minPpi + ").", pl); } catch (e5) { /* n/a */ }
  }
  for (var r = 0; r < doc.rasterItems.length; r++) {
    try { var ri = MCP.imageInfo(doc.rasterItems[r]); if (ri.effectivePpi && a.forPrint && ri.effectivePpi < minPpi) add("warning", "LOW_RESOLUTION", "Effective " + ri.effectivePpi + " ppi (< " + minPpi + ").", doc.rasterItems[r]); } catch (e6) { /* n/a */ }
  }
  for (var l = 0; l < doc.layers.length; l++) {
    var ly = doc.layers[l];
    if (ly.pageItems.length === 0 && ly.layers.length === 0) add("info", "EMPTY_LAYER", "Layer \"" + ly.name + "\" is empty.");
    if (!ly.visible && ly.pageItems.length) add("info", "HIDDEN_LAYER", "Layer \"" + ly.name + "\" is hidden (" + ly.pageItems.length + " items will not print).");
  }
  var counts = { error: 0, warning: 0, info: 0 };
  for (var c = 0; c < issues.length; c++) counts[issues[c].severity]++;
  var max = a.maxIssues || 300;
  return {
    passed: counts.error === 0, counts: counts, colorMode: cmyk ? "CMYK" : "RGB",
    scannedPaths: scanned, truncated: scanned >= limit || issues.length > max,
    issues: issues.slice(0, max),
    thresholds: { minTextSize: minText, minStrokeWidth: minStroke, minPpi: minPpi, forPrint: !!a.forPrint }
  };
};
/* ES3 library. The caller supplies only prevalidated data through toJsxLiteral.
 * A transaction starts with an empty Illustrator session. No close-by-name or fallback. */
var Sign = {};
Sign.check = function (condition, message) {
  if (!condition) MCP.fail("VALIDATION_ERROR", message);
};
Sign.empty = function () {
  Sign.check(app.documents.length === 0, "An Illustrator document is already open. No changes made.");
};
Sign.active = function (doc) {
  Sign.check(
    app.documents.length === 1 && app.activeDocument === doc && MCP.pinned === doc,
    "Ownership of the proof document changed."
  );
};
Sign.newFile = function (path) {
  var file = new File(path);
  Sign.check(!file.exists && !new Folder(path).exists, "Output already exists: " + path);
  return file;
};
Sign.fileMatch = function (doc, file) {
  Sign.active(doc);
  Sign.check(file.exists && file.length > 0 && doc.fullName.fsName === file.fsName, "Unexpected document path.");
};
Sign.one = function (doc, name, uuid) {
  Sign.active(doc);
  var named = MCP.find(doc, { name: name });
  Sign.check(named.length === 1 && named[0].uuid, "Missing or ambiguous object: " + name);
  var exact = MCP.find(doc, { uuid: uuid || named[0].uuid });
  Sign.check(
    exact.length === 1 && named[0].uuid === exact[0].uuid && exact[0].name === name,
    "UUID mismatch: " + name
  );
  return exact[0];
};
Sign.near = function (a, b, t) {
  return isFinite(a) && isFinite(b) && Math.abs(a - b) <= t;
};
Sign.boxMatches = function (a, b, t) {
  return (
    Sign.near(a.x, b.x, t) &&
    Sign.near(a.y, b.y, t) &&
    Sign.near(a.width, b.width, t) &&
    Sign.near(a.height, b.height, t)
  );
};
Sign.inside = function (a, b, t) {
  return (
    a.x >= b.x - t && a.y >= b.y - t && a.x + a.width <= b.x + b.width + t && a.y + a.height <= b.y + b.height + t
  );
};
Sign.intersects = function (a, b) {
  return a.x + a.width > b.x && b.x + b.width > a.x && a.y + a.height > b.y && b.y + b.height > a.y;
};
Sign.measure = function (frame) {
  var duplicate = frame.duplicate(),
    outlines = null,
    b;
  try {
    outlines = duplicate.createOutline();
    b = MCP.box(outlines.geometricBounds);
    Sign.check(b.width > 0 && b.height > 0, "Empty outlined copy.");
    return b;
  } finally {
    if (outlines) outlines.remove();
    else if (duplicate) duplicate.remove();
  }
};
Sign.checkFont = function (frame, spec) {
  Sign.check(frame.kind === TextType.POINTTEXT && frame.contents === spec.content, "Wrong text: " + spec.name);
  Sign.check(frame.characters.length === spec.content.length, "Wrong character count: " + spec.name);
  var attr;
  for (var k = 0; k < frame.characters.length; k++) {
    attr = frame.characters[k].characterAttributes;
    Sign.check(
      attr.textFont.name === spec.font[0] &&
        Sign.near(attr.size, spec.fontSize, 0.15) &&
        attr.tracking === spec.tracking,
      "Substitution, tracking or size mismatch: " + spec.name
    );
  }
};
/* The Node plan supplies a measured ink box, not a typographic frame or a guessed baseline. */
Sign.fit = function (frame, spec, target) {
  MCP.styleText(frame.textRange, {
    font: spec.font,
    fontSize: spec.fontSize,
    tracking: spec.tracking,
    color: spec.color,
    align: "left"
  });
  Sign.checkFont(frame, spec);
  var ink = Sign.measure(frame);
  var ratio = Math.min(target.width / ink.width, target.height / ink.height);
  Sign.check(Math.abs(ratio - 1) <= 0.04, "Font metrics differ from the planned font: " + spec.name);
  if (Math.abs(1 - ratio) > 0.0002) {
    var corrected = spec.fontSize * ratio;
    Sign.check(corrected >= 1 && corrected <= 1296, "Font size exceeds the supported range.");
    frame.textRange.characterAttributes.size = corrected;
    ink = Sign.measure(frame);
  }
  frame.translate(
    target.x + (target.width - ink.width) / 2 - ink.x,
    ink.y - target.y - (target.height - ink.height) / 2
  );
  return Sign.measure(frame);
};
Sign.group = function (doc, job) {
  var layer = MCP.findLayer(doc, job.plan.layers[1], false);
  var group = layer.groupItems.add();
  group.name = job.group;
  for (var i = 0; i < job.parts.length; i++) {
    var it = Sign.one(doc, job.parts[i]);
    it.move(group, ElementPlacement.PLACEATBEGINNING);
  }
};
Sign.guards = function (job) {
  var p = job.plan;
  Sign.check(job.version === "v001" || job.version === "v002", "Unknown version.");
  Sign.check(
    p.width > 0 &&
      p.width <= 16383 &&
      p.height > 0 &&
      p.height <= 16383 &&
      p.colorMode === "RGB" &&
      p.stopOnError &&
      p.newDocument &&
      p.layers.length === 3 &&
      p.elements.length === job.expected.length,
    "Invalid plan."
  );
  Sign.check(
    job.size.workingScale > 0 && job.size.workingScale <= 1 && 240000 / p.width <= 776,
    "Invalid scale for 2400px preview."
  );
  Sign.check(
    Sign.near(p.width, (job.size.productionWidthMm * job.size.workingScale * 72) / 25.4, 0.005) &&
      Sign.near(p.height, (job.size.productionHeightMm * job.size.workingScale * 72) / 25.4, 0.005),
    "Scale mismatch."
  );
  var names = {};
  for (var i = 0; i < p.elements.length; i++) {
    var e = p.elements[i];
    Sign.check(
      !names[e.name] &&
        e.name === job.expected[i].name &&
        (e.type === "text" || e.type === "path" || e.type === "rect"),
      "Unsupported element."
    );
    names[e.name] = e.type;
    if (e.type === "text") {
      var f = MCP.findFont(e.font[0]);
      Sign.check(f && f.name === e.font[0], "Install the exact font first: " + e.font[0]);
      Sign.check(
        job.slots[e.name] && e.content === job.required[e.name] && e.font.length === 1 && !e.width && !e.height,
        "Required text mismatch."
      );
    }
  }
  Sign.check(
    names.business_name === "text" &&
      names.Background === "rect" &&
      job.parts.length === 3 &&
      names[job.parts[0]] === "path" &&
      names[job.parts[1]] === "path" &&
      names[job.parts[2]] === "path" &&
      (job.required.phone ? names.phone === "text" && p.elements.length === 6 : p.elements.length === 5),
    "Missing required artwork."
  );
};
Sign.start = function (job) {
  Sign.empty();
  var p = job.plan;
  var doc = app.documents.add(DocumentColorSpace.RGB, p.width, p.height);
  MCP.pinned = doc;
  Sign.active(doc);
  Sign.check(doc.layers.length === 1 && doc.pageItems.length === 0, "Unexpected new-document preset.");
  doc.layers[0].name = p.layers[p.layers.length - 1]; /* Localized Layer 1 */
  p.newDocument = false;
  var run;
  try {
    run = MCP.ops.execute_plan(p);
  } finally {
    p.newDocument = true;
  }
  Sign.check(
    run.failed.length === 0 && run.built.length === p.elements.length && MCP.warnings.length === 0,
    "Partial plan execution: " + MCP.stringify(run.failed) + " " + MCP.stringify(MCP.warnings)
  );
  Sign.group(doc, job);
  for (var i = 0; i < p.elements.length; i++) {
    var el = p.elements[i];
    if (el.type === "text") Sign.fit(Sign.one(doc, el.name), el, job.expected[i].bounds);
  }
  return doc;
};
Sign.inspect = function (doc, job, ids) {
  Sign.active(doc);
  MCP.useArtboard(doc, 0);
  var p = job.plan,
    meta = MCP.docInfo(doc),
    ab = meta.artboards[0],
    i,
    it,
    info,
    el,
    target,
    b;
  Sign.check(
    meta.artboards.length === 1 &&
      Sign.near(ab.width, p.width, 0.05) &&
      Sign.near(ab.height, p.height, 0.05) &&
      meta.colorMode === "RGB" &&
      doc.layers.length === p.layers.length,
    "Artboard or color mode mismatch."
  );
  var layers = [],
    items = [],
    seen = {},
    currentIds = {};
  for (i = 0; i < doc.layers.length; i++) {
    var l = doc.layers[i];
    Sign.check(
      l.name === p.layers[i] && l.visible && !l.locked && l.layers.length === 0,
      "Unexpected layer state."
    );
    layers.push(l.name);
  }
  var group = Sign.one(doc, job.group, ids && ids[job.group]);
  Sign.check(
    group.typename === "GroupItem" &&
      MCP.layerOf(group).name === p.layers[1] &&
      !group.hidden &&
      !group.locked &&
      group.opacity === 100 &&
      !group.clipped &&
      group.pageItems.length === job.parts.length,
    "Invalid symbol group."
  );
  currentIds[job.group] = group.uuid;
  Sign.check(doc.pageItems.length === p.elements.length + 1, "Unexpected page item count.");
  var pages = [];
  var inventory = Sign.inventory(doc, { pageSize: 32, maxItems: 64, maxChars: 256 }, function (page) {
    pages.push(page);
  });
  Sign.check(
    !inventory.truncated && inventory.layers === layers.length && inventory.items === p.elements.length + 1,
    "Incomplete inventory: " + MCP.stringify(inventory)
  );
  for (i = 0; i < p.elements.length; i++) {
    el = p.elements[i];
    target = job.expected[i];
    it = Sign.one(doc, el.name, ids && ids[el.name]);
    info = MCP.info(it);
    Sign.check(
      !seen[info.uuid] &&
        info.layer === el.layer &&
        !info.hidden &&
        info.opacity === 100 &&
        info.fill &&
        info.fill.hex === target.fill.hex,
      "Visibility, identity, layer or color mismatch: " + el.name
    );
    seen[info.uuid] = true;
    currentIds[el.name] = info.uuid;
    if (el.type === "text") {
      Sign.check(
        it.typename === "TextFrame" &&
          !it.locked &&
          it.editable === true &&
          info.font === el.font[0] &&
          it.contents === job.required[el.name],
        "Text is not editable or contents changed."
      );
      var actual = {
        name: el.name,
        content: el.content,
        font: el.font,
        fontSize: info.fontSize,
        tracking: el.tracking
      };
      Sign.check(Math.abs(actual.fontSize / el.fontSize - 1) <= 0.041, "Font changed unexpectedly.");
      Sign.checkFont(it, actual);
      info.editable = true;
      info.overflow = MCP.overflows(it);
      Sign.check(info.overflow === false, "Cannot verify overflow.");
      info.geometricBounds = info.bounds;
      info.bounds = Sign.measure(it);
      b = info.bounds;
      Sign.check(
        Sign.inside(b, job.slots[el.name], 0.3) &&
          Sign.boxMatches(b, target.bounds, Math.max(0.3, target.bounds.height * 0.04)),
        "Wrong ink box: " + el.name
      );
    } else {
      Sign.check(
        info.type === "PathItem" &&
          info.closed &&
          info.pointCount === target.pointCount &&
          !info.stroke &&
          Sign.boxMatches(info.bounds, target.bounds, 0.4),
        "Wrong shape: " + el.name
      );
      if (el.type === "path") {
        Sign.check(!it.locked && it.parent.uuid === group.uuid, "Detached logo path.");
        info.group = group.name;
      } else Sign.check(it.locked && Sign.boxMatches(info.bounds, target.bounds, 0.05), "Background mismatch.");
    }
    b = info.bounds;
    Sign.check(
      b.x >= -0.05 && b.y >= -0.05 && b.x + b.width <= p.width + 0.05 && b.y + b.height <= p.height + 0.05,
      "Outside artboard."
    );
    items.push(info);
  }
  for (i = 0; i < items.length; i++) {
    if (items[i].type !== "TextFrame") continue;
    for (var j = 0; j < items.length; j++) {
      if (i !== j && items[j].name !== "Background")
        Sign.check(!Sign.intersects(items[i].bounds, items[j].bounds), "Overlapping text.");
    }
  }
  var flight = MCP.ops.preflight_document({ forPrint: false });
  Sign.check(
    flight.passed && !flight.truncated && !flight.counts.warning && !MCP.warnings.length,
    "Preflight failed: " + MCP.stringify(flight.issues)
  );
  return {
    ids: currentIds,
    inspection: {
      source: "illustrator",
      colorMode: meta.colorMode,
      widthPt: ab.width,
      heightPt: ab.height,
      layers: layers,
      items: items,
      failed: [],
      warnings: [],
      truncated: false
    },
    inventory: { summary: inventory, pages: pages },
    preflight: flight
  };
};

/* Read-only, iterative Illustrator inventory. Emit bounded pages to a local callback.
 * The last summary determines completeness. Never index pages without a complete summary. */
Sign.sourceColor = function (c) {
  if (c && c.typename === "SpotColor") {
    return { type: "spot", spot: c.spot.name, tint: c.tint, base: MCP.describeColor(c.spot.color) };
  }
  return MCP.describeColor(c);
};
Sign.runs = function (text) {
  var list = [],
    last = "",
    chars = text.characters,
    ca,
    size = chars.length;
  for (var k = 0; k < size; k++) {
    ca = chars[k].characterAttributes;
    var style = {
      font: ca.textFont.name,
      family: ca.textFont.family,
      style: ca.textFont.style,
      size: ca.size,
      tracking: ca.tracking,
      leading: ca.autoLeading ? null : ca.leading,
      fill: Sign.sourceColor(ca.fillColor)
    };
    var key = MCP.stringify(style);
    if (k === 0 || last !== key) list.push({ offset: k, length: 1, attributes: style });
    else list[list.length - 1].length++;
    last = key;
  }
  return list;
};

Sign.inventory = function (doc, limits, emit) {
  var result = {
    layers: 0,
    items: 0,
    characters: 0,
    pages: 0,
    declared: doc.pageItems.length,
    truncated: false,
    errors: []
  };
  var size = limits.pageSize || 256,
    max = limits.maxItems || 100000,
    maxChars = limits.maxChars || 100000;
  Sign.check(
    size > 0 && size <= 5000 && size % 1 === 0 && max > 0 && max <= 100000 && maxChars > 0 && maxChars <= 500000,
    "Invalid inventory limit."
  );
  var stack = [],
    page = [],
    seen = {};
  function visit(collection, parent, id, kind, depth) {
    if (collection.length > 0)
      stack.push({
        collection: collection,
        owner: parent,
        parentId: id,
        kind: kind,
        depth: depth,
        index: 0,
        length: collection.length
      });
  }
  function flush() {
    if (!page.length) return;
    emit(page, result.pages++);
    page = [];
  }
  visit(doc.layers, doc, null, "layer", 0);
  while (stack.length) {
    var branch = stack[stack.length - 1];
    if (branch.index >= branch.length) {
      stack.pop();
      continue;
    }
    if (branch.depth > 128 || result.layers + result.items >= max) {
      result.truncated = true;
      break;
    }
    var i = branch.index++,
      node = branch.collection[i];
    /* Some host collections expose descendants. Only the direct owner may emit an item. */
    if (node.parent !== branch.owner) continue;
    var id = (branch.parentId ? branch.parentId + "/" : "") + (branch.kind === "layer" ? "L" : "I") + String(i);
    var row = { id: id, parent: branch.parentId, kind: branch.kind, name: node.name };
    if (branch.kind === "layer") {
      result.layers++;
      row.locked = node.locked;
      row.visible = node.visible;
      visit(node.layers, node, id, "layer", branch.depth + 1);
      visit(node.pageItems, node, id, "item", branch.depth + 1);
    } else {
      result.items++;
      if (node.typename === "TextFrame") {
        result.characters += node.characters.length;
        if (result.characters > maxChars) {
          result.truncated = true;
          break;
        }
      }
      var info = MCP.info(node, false);
      if (!info.uuid || seen["uuid:" + info.uuid]) {
        result.errors.push("Missing or duplicate UUID at " + id);
        break;
      }
      seen["uuid:" + info.uuid] = true;
      row.item = info;
      if (node.typename === "GroupItem") visit(node.pageItems, node, id, "item", branch.depth + 1);
      if (node.typename === "CompoundPathItem") visit(node.pathItems, node, id, "item", branch.depth + 1);
      if (node.typename === "TextFrame") {
        info.runs = Sign.runs(node);
        if (info.runs.length === 1) info.fill = info.runs[0].attributes.fill;
      }
      if (node.typename === "PathItem") {
        if (node.filled) info.fill = Sign.sourceColor(node.fillColor);
        if (node.stroked) info.stroke.color = Sign.sourceColor(node.strokeColor);
      }
    }
    page.push(row);
    if (page.length >= size) flush();
  }
  flush();
  if (result.items !== result.declared || doc.pageItems.length !== result.declared)
    result.errors.push("Page item count changed or traversal incomplete.");
  if (result.errors.length > 0) result.truncated = true;
  return result;
};

/* Keep v001 and v002 immutable. Work only inside brand new sibling directories. */
Sign.open = function (file) {
  Sign.empty();
  Sign.check(file.exists && file.length > 0 && !file.alias, "Missing or aliased proof file.");
  var doc = app.open(file);
  MCP.pinned = doc;
  Sign.fileMatch(doc, file);
  return doc;
};
Sign.close = function (doc, file) {
  Sign.fileMatch(doc, file);
  doc.close(SaveOptions.DONOTSAVECHANGES);
  MCP.pinned = null;
  Sign.empty();
};
Sign.save = function (doc, path) {
  Sign.active(doc);
  var file = Sign.newFile(path);
  MCP.ops.save_document_as({ path: file.fsName, pdfCompatible: true });
  Sign.fileMatch(doc, file);
  Sign.check(doc.saved && !MCP.warnings.length, "File not confirmed saved.");
  return file;
};
Sign.copy = function (original, path) {
  var file = Sign.newFile(path);
  Sign.check(
    original.exists &&
      original.length > 0 &&
      !original.alias &&
      original.copy(file.fsName) &&
      file.exists &&
      file.length === original.length,
    "Proof copy failed."
  );
  return file;
};
Sign.revise = function (doc, job, ids) {
  var changes = 0;
  for (var i = 0; i < job.plan.elements.length; i++) {
    var spec = job.plan.elements[i];
    if (spec.name !== "business_name") continue;
    var it = Sign.one(doc, spec.name, ids[spec.name]);
    Sign.check(
      it.typename === "TextFrame" &&
        it.editable &&
        it.contents === job.required.business_name &&
        MCP.layerOf(it).name === spec.layer,
      "Invalid revision target."
    );
    Sign.fit(it, spec, job.expected[i].bounds);
    changes++;
  }
  Sign.check(changes === 1, "Expected a single business name.");
};
Sign.outlineCopy = function (folder, original, job, ids) {
  var temp = Sign.copy(original, folder.fsName + "/outline-source.ai");
  var doc = Sign.open(temp);
  Sign.inspect(doc, job, ids);
  var n = doc.textFrames.length,
    converted = 0;
  for (var i = 0; i < job.plan.elements.length; i++) {
    var el = job.plan.elements[i];
    if (el.type !== "text") continue;
    var item = Sign.one(doc, el.name, ids[el.name]);
    var outline = item.createOutline();
    outline.name = "outline_" + el.name;
    converted++;
  }
  Sign.check(n > 0 && converted === n && doc.textFrames.length === 0, "Incomplete outlines.");
  var file = Sign.save(doc, folder.fsName + "/outline-review.ai");
  Sign.close(doc, file);
  doc = Sign.open(file);
  Sign.check(doc.textFrames.length === 0 && doc.pathItems.length > 0, "Outline copy did not round-trip.");
  for (i = 0; i < job.plan.elements.length; i++) {
    el = job.plan.elements[i];
    if (el.type === "text") {
      var g = Sign.one(doc, "outline_" + el.name);
      Sign.check(g.typename === "GroupItem" && g.pageItems.length > 0, "Empty outline group.");
    }
  }
  Sign.close(doc, file);
  Sign.check(temp.remove(), "Could not remove the temporary proof copy.");
  return { candidateOnly: true, textFrames: 0, converted: converted, bytes: file.length };
};
Sign.checkpoint = function (base, job, previous) {
  Sign.empty();
  Sign.guards(job);
  var folder = new Folder(base.fsName + "/" + job.version);
  Sign.check(!folder.exists && folder.create() && !folder.alias, "Version directory is not new.");
  var doc, source, ids;
  if (previous) {
    Sign.check(job.version === "v002" && previous.job.version === "v001", "Unexpected version.");
    ids = previous.ids;
    source = Sign.copy(new File(base.fsName + "/v001/editable.ai"), folder.fsName + "/revision-source.ai");
    doc = Sign.open(source);
    Sign.inspect(doc, previous.job, ids);
    Sign.revise(doc, job, ids);
  } else {
    Sign.check(job.version === "v001", "Missing base version.");
    doc = Sign.start(job);
  }
  var before = Sign.inspect(doc, job, ids);
  var file = Sign.save(doc, folder.fsName + "/editable.ai");
  Sign.close(doc, file);
  doc = Sign.open(file);
  var after = Sign.inspect(doc, job, before.ids);
  for (var k = 0; k < before.inspection.items.length; k++) {
    var old = before.inspection.items[k],
      current = after.inspection.items[k];
    Sign.check(
      old.uuid === current.uuid &&
        Sign.boxMatches(old.bounds, current.bounds, 0.05) &&
        (old.type !== "TextFrame" || Sign.near(old.fontSize, current.fontSize, 0.05)),
      "Saved object changed: " + old.name
    );
  }
  var sizes = [2400, 1200, 400, 160],
    png = [];
  for (var i = 0; i < sizes.length; i++) {
    var width = sizes[i];
    var out = Sign.newFile(folder.fsName + (i === 0 ? "/preview.png" : "/preview-" + width + ".png"));
    var result = MCP.ops.export_png({
      path: out.fsName,
      width: width,
      transparent: false,
      antiAliasing: true,
      artboards: [0]
    });
    Sign.check(out.exists && out.length > 0 && result.files.length === 1, "PNG export failed.");
    png.push({ width: width, bytes: out.length });
  }
  /* Prove that this re-opened frame can be edited, without modifying the original text. */
  var probe = Sign.one(doc, "business_name", before.ids.business_name).duplicate();
  try {
    probe.contents = "TEST";
    Sign.check(probe.contents === "TEST", "Text cannot be edited.");
  } finally {
    probe.remove();
  }
  Sign.close(doc, file);
  if (source) Sign.check(source.remove(), "Could not remove the temporary revision copy.");
  after.version = job.version;
  after.before = before.inspection;
  after.png = png;
  after.bytes = file.length;
  after.reopened = true;
  after.editedDuplicate = true;
  if (job.version === "v002") after.outline = Sign.outlineCopy(folder, file, job, after.ids);
  return after;
};
MCP.ops.signage_proof = function (args) {
  var prior = app.coordinateSystem,
    versions = [],
    previous = args.previous,
    base = new Folder(args.base);
  try {
    Sign.empty();
    Sign.check(
      parseFloat(app.version) >= 24 && base.exists && !base.alias,
      "Illustrator 24+ and a local output folder required."
    );
    for (var i = 0; i < args.jobs.length; i++) {
      var job = args.jobs[i];
      var checkpoint = Sign.checkpoint(base, job, previous);
      versions.push(checkpoint);
      previous = { job: job, ids: checkpoint.ids };
    }
    return { application: app.name, version: app.version, versions: versions, productionApproved: false };
  } finally {
    app.coordinateSystem = prior;
  }
};

var portable=true;
var command={"op":"signage_proof","args":{"jobs":[{"version":"v001","plan":{"newDocument":true,"width":1133.8582677165355,"height":255.1181102362205,"colorMode":"RGB","artboardName":"\uc11c\uc6b8\ubc14\ub978\uce58\uacfc \u00b7 4000x900 mm \u00b7 0.1x","layers":["01 \uc0c1\ud638","02 \uc2ec\ubcfc","03 \ubc30\uacbd"],"elements":[{"type":"rect","name":"Background","layer":"03 \ubc30\uacbd","x":0,"y":0,"width":1133.8582677165355,"height":255.1181102362205,"fill":{"hex":"#FFFFFF","cmyk":{"c":0,"m":0,"y":0,"k":0}},"stroke":"none","locked":true},{"type":"path","name":"logo_navy","layer":"02 \uc2ec\ubcfc","closed":true,"fill":{"hex":"#112F54","cmyk":{"c":80,"m":44,"y":0,"k":67}},"stroke":"none","points":[{"x":169.68188976377957,"y":67.86141732283465,"in":[155.90551181102364,67.86141732283465],"out":[152.844094488189,83.16850393700788],"corner":true},{"x":134.47559055118114,"y":78.57637795275592,"in":[146.72125984251971,83.16850393700788],"out":[113.04566929133861,70.9228346456693],"corner":true},{"x":105.392125984252,"y":112.25196850393702,"in":[94.67716535433074,87.76062992125986],"out":[111.51496062992129,130.6204724409449],"corner":true},{"x":120.69921259842523,"y":165.82677165354335,"in":[116.10708661417326,152.05039370078742],"out":[123.76062992125988,176.5417322834646],"corner":true},{"x":131.4141732283465,"y":164.296062992126,"in":[128.35275590551186,176.5417322834646],"out":[140.59842519685043,133.68188976377957],"corner":true},{"x":172.7433070866142,"y":145.92755905511814,"in":[160.49763779527564,129.08976377952757],"out":[157.436220472441,141.33543307086615],"corner":true},{"x":145.1905511811024,"y":181.13385826771656,"in":[151.3133858267717,158.1732283464567],"out":[137.53700787401579,207.15590551181106],"corner":true},{"x":105.392125984252,"y":179.6031496062992,"in":[113.04566929133861,207.15590551181106],"out":[97.73858267716538,152.05039370078742],"corner":true},{"x":82.43149606299215,"y":107.65984251968504,"in":[91.6157480314961,135.21259842519686],"out":[71.7165354330709,66.33070866141733],"corner":true},{"x":129.88346456692915,"y":55.615748031496075,"in":[97.73858267716538,43.37007874015749],"out":[145.1905511811024,60.20787401574804],"corner":true}]},{"type":"path","name":"logo_teal","layer":"02 \uc2ec\ubcfc","closed":true,"fill":{"hex":"#009D99","cmyk":{"c":100,"m":0,"y":3,"k":38}},"stroke":"none","points":[{"x":125.29133858267718,"y":118.37480314960631,"in":[145.1905511811024,129.08976377952757],"out":[149.78267716535436,121.43622047244097],"corner":true},{"x":200.29606299212602,"y":104.5984251968504,"in":[181.92755905511814,116.84409448818899],"out":[217.1338582677166,95.41417322834647],"corner":true},{"x":215.60314960629927,"y":133.68188976377957,"in":[223.25669291338588,110.7212598425197],"out":[209.48031496062995,152.05039370078742],"corner":true},{"x":206.41889763779534,"y":178.07244094488192,"in":[209.48031496062995,164.296062992126],"out":[200.29606299212602,207.15590551181106],"corner":true},{"x":166.62047244094492,"y":182.66456692913385,"in":[174.27401574803156,208.68661417322835],"out":[163.55905511811028,170.41889763779528],"corner":true},{"x":160.49763779527564,"y":156.6425196850394,"in":[165.0897637795276,162.76535433070867],"out":[171.21259842519686,155.11181102362207],"corner":true},{"x":180.39685039370082,"y":171.94960629921263,"in":[174.27401574803156,171.94960629921263],"out":[186.51968503937013,171.94960629921263],"corner":true},{"x":195.70393700787406,"y":130.6204724409449,"in":[188.05039370078742,148.98897637795278],"out":[174.27401574803156,138.2740157480315],"corner":true}]},{"type":"path","name":"logo_glint","layer":"02 \uc2ec\ubcfc","closed":true,"fill":{"hex":"#009D99","cmyk":{"c":100,"m":0,"y":3,"k":38}},"stroke":"none","points":[{"x":204.888188976378,"y":51.0236220472441,"in":[201.82677165354335,64.80000000000001],"out":[207.94960629921263,64.80000000000001],"corner":true},{"x":227.84881889763784,"y":73.98425196850394,"in":[214.07244094488192,70.9228346456693],"out":[214.07244094488192,77.0456692913386],"corner":true},{"x":204.888188976378,"y":96.94488188976379,"in":[207.94960629921263,83.16850393700788],"out":[201.82677165354335,83.16850393700788],"corner":true},{"x":181.92755905511814,"y":73.98425196850394,"in":[195.70393700787406,77.0456692913386],"out":[195.70393700787406,70.9228346456693],"corner":true}]},{"type":"text","name":"business_name","layer":"01 \uc0c1\ud638","content":"\uc11c\uc6b8\ubc14\ub978\uce58\uacfc","x":342.7993700787402,"y":70.06367077525535,"font":["Pretendard-ExtraBold"],"fontSize":127.98972514583353,"color":{"hex":"#112F54","cmyk":{"c":80,"m":44,"y":0,"k":67}},"align":"left","tracking":-18}],"swatches":[],"lockLayers":[],"stopOnError":true},"size":{"productionWidthMm":4000,"productionHeightMm":900,"workingScale":0.1,"documentWidthMm":400,"documentHeightMm":90,"widthPt":1133.8582677165355,"heightPt":255.1181102362205,"enlargement":10,"previewWidthPx":2400,"previewScalePercent":211.66666666666666,"previewPpiAtFullSize":15.24,"printProfile":null,"rasterEffectsPpi":null,"outputApproved":false},"slots":{"business_name":{"x":280.9133858267717,"y":48.472440944881896,"width":773.5748031496062,"height":158.1732283464567},"phone":{"x":280.9133858267717,"y":179.85826771653544,"width":773.5748031496062,"height":40.81889763779528}},"expected":[{"name":"Background","bounds":{"x":0,"y":0,"width":1133.8582677165355,"height":255.1181102362205},"pointCount":4,"fill":{"hex":"#FFFFFF"}},{"name":"logo_navy","bounds":{"x":79.9827651977539,"y":52.326622009277344,"width":92.76053619384766,"height":148.13653564453125},"pointCount":10,"fill":{"hex":"#112F54"}},{"name":"logo_teal","bounds":{"x":125.29133605957031,"y":101.89199829101562,"width":93.56965637207031,"height":99.20484924316406},"pointCount":8,"fill":{"hex":"#009D99"}},{"name":"logo_glint","bounds":{"x":181.9275665283203,"y":51.02362060546875,"width":45.92124938964844,"height":45.9212646484375},"pointCount":4,"fill":{"hex":"#009D99"}},{"name":"business_name","bounds":{"x":342.7993700787402,"y":70.06367077525535,"width":649.8028346456691,"height":114.99076868570981},"fill":{"hex":"#112F54"}}],"parts":["logo_navy","logo_teal","logo_glint"],"group":"dental_symbol","required":{"business_name":"\uc11c\uc6b8\ubc14\ub978\uce58\uacfc"}},{"version":"v002","plan":{"newDocument":true,"width":1133.8582677165355,"height":255.1181102362205,"colorMode":"RGB","artboardName":"\uc11c\uc6b8\ubc14\ub978\uce58\uacfc \u00b7 4000x900 mm \u00b7 0.1x","layers":["01 \uc0c1\ud638","02 \uc2ec\ubcfc","03 \ubc30\uacbd"],"elements":[{"type":"rect","name":"Background","layer":"03 \ubc30\uacbd","x":0,"y":0,"width":1133.8582677165355,"height":255.1181102362205,"fill":{"hex":"#FFFFFF","cmyk":{"c":0,"m":0,"y":0,"k":0}},"stroke":"none","locked":true},{"type":"path","name":"logo_navy","layer":"02 \uc2ec\ubcfc","closed":true,"fill":{"hex":"#112F54","cmyk":{"c":80,"m":44,"y":0,"k":67}},"stroke":"none","points":[{"x":169.68188976377957,"y":67.86141732283465,"in":[155.90551181102364,67.86141732283465],"out":[152.844094488189,83.16850393700788],"corner":true},{"x":134.47559055118114,"y":78.57637795275592,"in":[146.72125984251971,83.16850393700788],"out":[113.04566929133861,70.9228346456693],"corner":true},{"x":105.392125984252,"y":112.25196850393702,"in":[94.67716535433074,87.76062992125986],"out":[111.51496062992129,130.6204724409449],"corner":true},{"x":120.69921259842523,"y":165.82677165354335,"in":[116.10708661417326,152.05039370078742],"out":[123.76062992125988,176.5417322834646],"corner":true},{"x":131.4141732283465,"y":164.296062992126,"in":[128.35275590551186,176.5417322834646],"out":[140.59842519685043,133.68188976377957],"corner":true},{"x":172.7433070866142,"y":145.92755905511814,"in":[160.49763779527564,129.08976377952757],"out":[157.436220472441,141.33543307086615],"corner":true},{"x":145.1905511811024,"y":181.13385826771656,"in":[151.3133858267717,158.1732283464567],"out":[137.53700787401579,207.15590551181106],"corner":true},{"x":105.392125984252,"y":179.6031496062992,"in":[113.04566929133861,207.15590551181106],"out":[97.73858267716538,152.05039370078742],"corner":true},{"x":82.43149606299215,"y":107.65984251968504,"in":[91.6157480314961,135.21259842519686],"out":[71.7165354330709,66.33070866141733],"corner":true},{"x":129.88346456692915,"y":55.615748031496075,"in":[97.73858267716538,43.37007874015749],"out":[145.1905511811024,60.20787401574804],"corner":true}]},{"type":"path","name":"logo_teal","layer":"02 \uc2ec\ubcfc","closed":true,"fill":{"hex":"#009D99","cmyk":{"c":100,"m":0,"y":3,"k":38}},"stroke":"none","points":[{"x":125.29133858267718,"y":118.37480314960631,"in":[145.1905511811024,129.08976377952757],"out":[149.78267716535436,121.43622047244097],"corner":true},{"x":200.29606299212602,"y":104.5984251968504,"in":[181.92755905511814,116.84409448818899],"out":[217.1338582677166,95.41417322834647],"corner":true},{"x":215.60314960629927,"y":133.68188976377957,"in":[223.25669291338588,110.7212598425197],"out":[209.48031496062995,152.05039370078742],"corner":true},{"x":206.41889763779534,"y":178.07244094488192,"in":[209.48031496062995,164.296062992126],"out":[200.29606299212602,207.15590551181106],"corner":true},{"x":166.62047244094492,"y":182.66456692913385,"in":[174.27401574803156,208.68661417322835],"out":[163.55905511811028,170.41889763779528],"corner":true},{"x":160.49763779527564,"y":156.6425196850394,"in":[165.0897637795276,162.76535433070867],"out":[171.21259842519686,155.11181102362207],"corner":true},{"x":180.39685039370082,"y":171.94960629921263,"in":[174.27401574803156,171.94960629921263],"out":[186.51968503937013,171.94960629921263],"corner":true},{"x":195.70393700787406,"y":130.6204724409449,"in":[188.05039370078742,148.98897637795278],"out":[174.27401574803156,138.2740157480315],"corner":true}]},{"type":"path","name":"logo_glint","layer":"02 \uc2ec\ubcfc","closed":true,"fill":{"hex":"#009D99","cmyk":{"c":100,"m":0,"y":3,"k":38}},"stroke":"none","points":[{"x":204.888188976378,"y":51.0236220472441,"in":[201.82677165354335,64.80000000000001],"out":[207.94960629921263,64.80000000000001],"corner":true},{"x":227.84881889763784,"y":73.98425196850394,"in":[214.07244094488192,70.9228346456693],"out":[214.07244094488192,77.0456692913386],"corner":true},{"x":204.888188976378,"y":96.94488188976379,"in":[207.94960629921263,83.16850393700788],"out":[201.82677165354335,83.16850393700788],"corner":true},{"x":181.92755905511814,"y":73.98425196850394,"in":[195.70393700787406,77.0456692913386],"out":[195.70393700787406,70.9228346456693],"corner":true}]},{"type":"text","name":"business_name","layer":"01 \uc0c1\ud638","content":"\uc11c\uc6b8\ubc14\ub978\uce58\uacfc","x":280.9133858267717,"y":61.954973820347874,"font":["Pretendard-ExtraBold"],"fontSize":146.0403896715406,"color":{"hex":"#112F54","cmyk":{"c":80,"m":44,"y":0,"k":67}},"align":"left","tracking":26}],"swatches":[],"lockLayers":[],"stopOnError":true},"size":{"productionWidthMm":4000,"productionHeightMm":900,"workingScale":0.1,"documentWidthMm":400,"documentHeightMm":90,"widthPt":1133.8582677165355,"heightPt":255.1181102362205,"enlargement":10,"previewWidthPx":2400,"previewScalePercent":211.66666666666666,"previewPpiAtFullSize":15.24,"printProfile":null,"rasterEffectsPpi":null,"outputApproved":false},"slots":{"business_name":{"x":280.9133858267717,"y":48.472440944881896,"width":773.5748031496062,"height":158.1732283464567},"phone":{"x":280.9133858267717,"y":179.85826771653544,"width":773.5748031496062,"height":40.81889763779528}},"expected":[{"name":"Background","bounds":{"x":0,"y":0,"width":1133.8582677165355,"height":255.1181102362205},"pointCount":4,"fill":{"hex":"#FFFFFF"}},{"name":"logo_navy","bounds":{"x":79.9827651977539,"y":52.326622009277344,"width":92.76053619384766,"height":148.13653564453125},"pointCount":10,"fill":{"hex":"#112F54"}},{"name":"logo_teal","bounds":{"x":125.29133605957031,"y":101.89199829101562,"width":93.56965637207031,"height":99.20484924316406},"pointCount":8,"fill":{"hex":"#009D99"}},{"name":"logo_glint","bounds":{"x":181.9275665283203,"y":51.02362060546875,"width":45.92124938964844,"height":45.9212646484375},"pointCount":4,"fill":{"hex":"#009D99"}},{"name":"business_name","bounds":{"x":280.9133858267717,"y":61.954973820347874,"width":773.5748031496062,"height":131.20816259552475},"fill":{"hex":"#112F54"}}],"parts":["logo_navy","logo_teal","logo_glint"],"group":"dental_symbol","required":{"business_name":"\uc11c\uc6b8\ubc14\ub978\uce58\uacfc"}}]}};
var base, resultPath, message;
function help(reason) {
  if (reason.indexOf("already open")>=0) return "\uc5f4\ub9b0 \ubb38\uc11c\uac00 \uc788\uc5b4 \uc2e4\ud589\ud558\uc9c0 \uc54a\uc558\uc2b5\ub2c8\ub2e4. \uae30\uc874 \ubb38\uc11c\uc5d0 \ubcc0\uacbd \uc0ac\ud56d\uc740 \uc5c6\uc2b5\ub2c8\ub2e4.";
  if (reason.indexOf("exact font")>=0 || reason.indexOf("Substitution")>=0) return "Pretendard ExtraBold \uae00\uaf34\uc744 \ud655\uc778\ud558\uc138\uc694. \ub300\uccb4 \uae00\uaf34\ub85c \uc9c4\ud589\ud558\uc9c0 \uc54a\uc558\uc2b5\ub2c8\ub2e4.";
  if (reason.indexOf("UUID")>=0 || reason.indexOf("ambiguous")>=0) return "\uac1d\uccb4\ub97c \uc815\ud655\ud788 \uc2dd\ubcc4\ud560 \uc218 \uc5c6\uc5b4 \uc218\uc815\uc744 \uc911\ub2e8\ud588\uc2b5\ub2c8\ub2e4.";
  if (reason.indexOf("folder")>=0 || reason.indexOf("already exists")>=0) return "\uc0c8 \uacb0\uacfc \ud3f4\ub354\uac00 \ud544\uc694\ud569\ub2c8\ub2e4. \uc4f0\uae30 \uac00\ub2a5\ud55c \ub85c\uceec \ud3f4\ub354\uc5d0\uc11c \uc2e4\ud589\ud558\uc138\uc694.";
  return "\uc2dc\uc548 \uac80\uc99d\uc774 \uc911\ub2e8\ub418\uc5c8\uc2b5\ub2c8\ub2e4. \uc0dd\uc131\ub41c \ud30c\uc77c\uc744 \uc81c\uc791\uc5d0 \uc0ac\uc6a9\ud558\uc9c0 \ub9c8\uc138\uc694.";
}
try {
  if (portable) {
    Sign.empty();
    base=new Folder(new File($.fileName).parent.fsName+"/illustrator-proof-"+new Date().getTime());
    Sign.check(!base.exists && base.create(),"Cannot create a new output folder.");
    resultPath=base.fsName+"/receipt.json";
  } else {
    base=new Folder("");
    resultPath="";
  }
  Sign.newFile(resultPath);
  command.args.base=base.fsName;
  if (app.documents.length) {
    message=MCP.stringify({ok:false,error:{code:"VALIDATION_ERROR",message:"An Illustrator document is already open. No changes made."}});
    MCP.writeResult(resultPath,message);
  } else {
    message=MCP.main(command,resultPath);
  }
  Sign.check(new File(resultPath).exists && new File(resultPath).length>0,"Could not write receipt.");
  if (portable) alert(message.indexOf('"ok":true')===1 ?
    "\uc2dc\uc548 \uc800\uc7a5\uacfc \uc7ac\uc5f4\uae30 \uac80\uc0ac\ub97c \ub9c8\ucce4\uc2b5\ub2c8\ub2e4. \uc81c\uc791 \uc804 \uac80\ud1a0\uac00 \ud544\uc694\ud569\ub2c8\ub2e4.\n" + base.fsName :
    help(message) + "\n" + base.fsName + "\n" + message.slice(0,400));
  return message;
} catch (e) {
  if (portable) alert(help(String(e.message||e))+"\n"+String(e.message||e));
  else throw e;
}
}());
