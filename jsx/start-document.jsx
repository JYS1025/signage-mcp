/* Sign.inspect measures outlines on temporary duplicates. Run it only before saveAs:
 * even removing the duplicate can leave an otherwise clean document marked as edited. */
Guide.verifyNew = function (doc, before, view) {
  var pages = [],
    frames = doc.textFrames;
  var summary = Sign.inventory(doc, { pageSize: 32, maxItems: 64, maxChars: 256 }, function (page) {
    pages.push(page);
  });
  Guide.guard(
    !summary.truncated &&
      doc.artboards.length === 1 &&
      doc.documentColorSpace === DocumentColorSpace.RGB &&
      Guide.same(view, Guide.view(doc, 0)) &&
      Guide.same(before, { summary: summary, pages: pages }),
    "mismatch"
  );
  for (var i = 0; i < frames.length; i++) {
    Guide.guard(frames[i].editable === true && MCP.overflows(frames[i]) === false, "mismatch");
  }
  Guide.guard(doc.saved === true && !MCP.warnings.length, "mismatch");
};
/* Separate from the empty-session proof. The generated document must be the only addition. */
Guide.create = function (job, folder, stamp) {
  var old = Guide.openDocs();
  Sign.guards(job);
  Sign.empty = function () {
    Guide.guard(app.documents.length === old.length, "ownership");
  };
  Sign.active = function (doc) {
    Guide.owned(doc, old, null);
  };
  var doc = Sign.start(job);
  Guide.owned(doc, old, null);
  var assessment = Sign.inspect(doc, job, null);
  var v = Guide.view(doc, 0);
  var preview = Guide.png(doc, old, null, folder, "after.png", 0, v);
  var file = Guide.saveNew(doc, old, null, folder, stamp);
  Guide.verifyNew(doc, assessment.inventory, v);
  Guide.owned(doc, old, file);
  return {
    operation: "create",
    stamp: stamp,
    version: String(app.version),
    after: preview,
    inspection: assessment.inspection,
    bytes: file.length,
    originalOpen: true,
    approvedForProduction: false
  };
};
