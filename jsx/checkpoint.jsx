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
