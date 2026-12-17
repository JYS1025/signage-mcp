/* Runs against a newly opened private copy only. The starting documents are never closed. */
Guide.freshFile = function (folder, leaf) {
  var dest = folder.fsName + "/" + leaf,
    out = new File(dest);
  Guide.guard(
    folder.exists && !folder.alias && !out.exists && !out.alias && !new Folder(dest).exists,
    "destination"
  );
  return out;
};
Guide.owned = function (doc, old, file) {
  Guide.guard(
    doc && doc === app.activeDocument && doc === MCP.pinned && app.documents.length === old.length + 1,
    "ownership"
  );
  for (var i = 0; i < old.length; i++) {
    Guide.guard(doc !== old[i], "ownership");
    var present = false;
    for (var k = 0; k < app.documents.length; k++) {
      if (old[i] === app.documents[k]) {
        present = true;
        break;
      }
    }
    Guide.guard(present, "ownership");
  }
  if (file) Guide.guard(doc.fullName.fsName === file.fsName && file.exists && !file.alias, "ownership");
};
Guide.openDocs = function () {
  var docs = [];
  for (var i = 0; i < app.documents.length; i++) docs.push(app.documents[i]);
  return docs;
};
Guide.artwork = function (doc, v) {
  var items = [],
    ids = [],
    entries = {},
    all = doc.pageItems;
  Guide.guard(all.length > 0 && all.length <= 5000, "limit");
  for (var i = 0; i < all.length; i++) {
    var it = all[i],
      key = "$" + it.uuid;
    Guide.guard(it.uuid && !entries[key], "identity");
    entries[key] = it;
    ids.push(key);
    if (it.parent.typename !== "Layer") continue;
    var b = Guide.rect(it, v);
    var rec = {
      id: it.uuid,
      type: it.typename,
      layer: it.parent.name,
      box: b,
      hidden: it.hidden || it.parent.visible === false,
      locked: it.locked
    };
    if (it.typename === "TextFrame") rec.value = it.contents;
    items.push(rec);
  }
  return { items: items, entries: entries, ids: ids.sort(), total: all.length };
};
Guide.intersection = function (a, b) {
  var w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  var h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w > 0.1 && h > 0.1 ? w * h : 0;
};
Guide.verifyArtwork = function (before, after, changed) {
  Guide.guard(Guide.same(before.ids, after.ids), "identity");
  var prev = before.items,
    next = after.items;
  Guide.guard(prev.length === next.length && before.total === after.total, "others");
  var i, j;
  for (i = 0; i < prev.length; i++) {
    var a = prev[i],
      b = next[i];
    Guide.guard(a.id === b.id, "others");
    if (!changed["$" + a.id]) {
      Guide.guard(Guide.same(a, b), "others");
      continue;
    }
    for (j = 0; j < prev.length; j++) {
      if (i === j || prev[j].hidden) continue;
      var other = prev[j],
        newOther = next[j];
      if (
        other.type !== "TextFrame" &&
        !changed["$" + other.id] &&
        Guide.contains(other.box, a.box, 0.01) &&
        Guide.contains(other.box, b.box, 0.01)
      )
        continue;
      Guide.guard(
        Guide.intersection(b.box, newOther.box) <= Guide.intersection(a.box, other.box) + 0.05,
        "overlap"
      );
    }
  }
};
Guide.change = function (it, base, edit, view) {
  var factor = edit.scale === undefined ? 100 : edit.scale,
    track = edit.tracking || 0,
    x = edit.dxMm || 0,
    y = edit.dyMm || 0;
  Guide.guard(
    factor >= 75 &&
      factor <= 125 &&
      factor === Math.floor(factor) &&
      Math.abs(track) <= 100 &&
      track === Math.floor(track) &&
      Math.abs(x) <= 500 &&
      Math.abs(y) <= 500,
    "range"
  );
  Guide.guard(!edit.align || (!x && !y && /^(center|centerX|centerY)$/.test(edit.align)), "range");
  var before = base.bounds,
    original,
    desiredSize;
  if (base.text) {
    original = Guide.character(it.characters[0].characterAttributes);
    desiredSize = (base.text.size * factor) / 100;
    Guide.guard(
      desiredSize >= 1 && desiredSize <= 1296 && (!track || Math.abs(base.text.tracking + track) <= 500),
      "range"
    );
    if (edit.replace !== undefined) {
      Guide.guard(/^[가-힣a-zA-Z0-9 ()·.&!+\-,'/]{1,60}$/.test(edit.replace) && /\S/.test(edit.replace), "text");
      if (/^(?:\+82[- .]?)?0?\d{1,3}[- .]?\d{3,4}[- .]?\d{4}$/.test(base.text.value))
        Guide.guard(/^0\d{1,2}-\d{3,4}-\d{4}$/.test(edit.replace), "phone");
      it.contents = edit.replace;
    }
    if (factor !== 100) it.textRange.characterAttributes.size = desiredSize;
    if (track) it.textRange.characterAttributes.tracking = base.text.tracking + track;
  } else {
    Guide.guard(!track && edit.replace === undefined, "kind");
    if (factor !== 100) it.resize(factor, factor, true, true, true, true, factor, Transformation.CENTER);
  }
  var rect = Guide.rect(it, view);
  var cx =
    (edit.align === "center" || edit.align === "centerX" ? view.width / 2 : before.x + before.width / 2) +
    (x * 72) / 25.4;
  var cy =
    (edit.align === "center" || edit.align === "centerY" ? view.height / 2 : before.y + before.height / 2) +
    (y * 72) / 25.4;
  var dx = cx - rect.x - rect.width / 2,
    dy = cy - rect.y - rect.height / 2;
  if (Math.abs(dx) > 0.0001 || Math.abs(dy) > 0.0001) it.translate(dx, -dy);
  var result = Guide.item(it, view),
    b = result.bounds;
  Guide.guard(Math.abs(b.x + b.width / 2 - cx) < 0.08 && Math.abs(b.y + b.height / 2 - cy) < 0.08, "geometry");
  if (base.text) {
    var actual = Guide.character(it.characters[0].characterAttributes);
    Guide.guard(
      result.text.value === (edit.replace || base.text.value) &&
        result.text.tracking === base.text.tracking + track &&
        Math.abs(actual.size - desiredSize) < 0.04,
      "font"
    );
    original.size = actual.size;
    original.tracking = actual.tracking;
    Guide.guard(Guide.same(original, actual), "font");
  } else {
    Guide.guard(
      Math.abs(b.width - (before.width * factor) / 100) < 0.2 &&
        Math.abs(b.height - (before.height * factor) / 100) < 0.2,
      "geometry"
    );
  }
  Guide.guard(!Guide.same(base, result), "unchanged");
  return result;
};
Guide.png = function (doc, old, file, folder, name, n, view) {
  Guide.owned(doc, old, file);
  var preview = Guide.freshFile(folder, name);
  var width = Math.floor(Math.min(1800, view.width * 7.7, (1800 * view.width) / view.height));
  Guide.guard(width >= 32 && (width * view.height) / view.width >= 20, "board");
  var out = MCP.ops.export_png({
    path: preview.fsName,
    width: width,
    transparent: false,
    antiAliasing: true,
    artboards: [n]
  });
  Guide.owned(doc, old, file);
  Guide.guard(preview.exists && preview.length > 0 && out.files.length === 1 && !MCP.warnings.length, "preview");
  return { bytes: preview.length, width: width };
};
Guide.saveNew = function (doc, old, file, folder, stamp) {
  Guide.owned(doc, old, file);
  var dest = Guide.freshFile(folder, "edit-" + stamp + ".ai");
  Guide.guard(!MCP.warnings.length, "output");
  MCP.ops.save_document_as({ path: dest.fsName, pdfCompatible: true, embedICCProfile: true });
  Guide.owned(doc, old, dest);
  Guide.guard(doc.saved === true && dest.length > 0 && !MCP.warnings.length, "output");
  return dest;
};
Guide.changeCopy = function (state, edits, folder, stamp) {
  Guide.guard(Guide.same(Guide.capture(), state), "stale");
  Guide.guard(/^[a-zA-Z0-9-]{6,48}$/.test(stamp) && edits.length >= 1 && edits.length <= 4, "range");
  var source = app.activeDocument,
    sourceFile = Guide.file(source);
  var baseline = Guide.artwork(source, Guide.view(source, state.artboard));
  var old = Guide.openDocs(),
    temp = Guide.freshFile(folder, "base-" + stamp + ".ai");
  Guide.guard(sourceFile.copy(temp.fsName) && temp.exists && temp.length === state.bytes && !temp.alias, "copy");
  Guide.guard(Guide.same(Guide.capture(), state), "stale");
  var doc = app.open(temp);
  MCP.pinned = doc;
  Guide.owned(doc, old, temp);
  Guide.guard(
    doc.saved === true &&
      doc.layers.length === state.layers &&
      doc.artboards.length === state.boards &&
      doc.pageItems.length === state.objects &&
      !doc.placedItems.length,
    "mismatch"
  );
  Guide.guard((doc.documentColorSpace === DocumentColorSpace.CMYK ? "CMYK" : "RGB") === state.mode, "mismatch");
  var v = Guide.view(doc, state.artboard);
  Guide.guard(v.width === state.width && v.height === state.height, "mismatch");
  var art = Guide.artwork(doc, v),
    i,
    rec,
    target;
  Guide.guard(Guide.same(baseline.ids, art.ids), "identity");
  Guide.guard(Guide.same(baseline.items, art.items), "mismatch");
  for (i = 0; i < state.selected.length; i++) {
    rec = state.selected[i];
    target = art.entries["$" + rec.uuid];
    Guide.guard(target && Guide.same(Guide.item(target, v), rec), "identity");
  }
  var preview = Guide.png(doc, old, temp, folder, "before.png", state.artboard, v);
  var changed = {},
    updated = [];
  for (i = 0; i < edits.length; i++) {
    var edit = edits[i],
      index = "ABCD".indexOf(edit.key);
    Guide.guard(index >= 0 && index < state.selected.length && edit.key.length === 1, "identity");
    rec = state.selected[index];
    Guide.guard(!changed["$" + rec.uuid], "identity");
    Guide.owned(doc, old, temp);
    target = art.entries["$" + rec.uuid];
    Guide.guard(target && Guide.same(Guide.item(target, v), rec), "stale");
    updated.push(Guide.change(target, rec, edit, v));
    changed["$" + rec.uuid] = true;
  }
  app.redraw();
  Guide.owned(doc, old, temp);
  Guide.verifyArtwork(art, Guide.artwork(doc, v), changed);
  var result = Guide.png(doc, old, temp, folder, "after.png", state.artboard, v);
  Guide.guard(
    source.saved &&
      Guide.file(source).fsName === state.path &&
      sourceFile.length === state.bytes &&
      sourceFile.modified.getTime() === state.modified,
    "stale"
  );
  var out = Guide.saveNew(doc, old, temp, folder, stamp);
  var finalArt = Guide.artwork(doc, v);
  Guide.verifyArtwork(art, finalArt, changed);
  for (i = 0; i < updated.length; i++)
    Guide.guard(Guide.same(updated[i], Guide.item(finalArt.entries["$" + updated[i].uuid], v)), "mismatch");
  Guide.guard(source.saved && Guide.file(source).fsName === state.path && app.activeDocument === doc, "ownership");
  return {
    operation: "copy",
    stamp: stamp,
    version: String(app.version),
    before: preview,
    after: result,
    edited: updated,
    bytes: out.length,
    originalOpen: true,
    approvedForProduction: false
  };
};
