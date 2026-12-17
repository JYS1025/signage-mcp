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
