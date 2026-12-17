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
