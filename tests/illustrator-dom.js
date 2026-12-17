/*
 * In-memory Illustrator DOM subset for the fixed JSX transaction. No host APIs or disk writes.
 * Geometry is fontkit/resvg-backed. This cannot establish Adobe's font or file-format behaviour.
 */
const files = new Map(),
  dirs = new Set(["/proof"]);
const saves = [],
  exportsLog = [],
  closed = [],
  alerts = [];
let counter = 0;
const $ = { fileName: "/proof/run-signage.jsx" };
function alert(message) {
  alerts.push(message);
}
class Folder {
  constructor(path) {
    this.fsName = path;
  }
  get exists() {
    return dirs.has(this.fsName);
  }
  create() {
    dirs.add(this.fsName);
    return true;
  }
}
class File {
  constructor(path) {
    this.fsName = path;
  }
  get parent() {
    return new Folder(this.fsName.slice(0, this.fsName.lastIndexOf("/")));
  }
  get exists() {
    return files.has(this.fsName);
  }
  get length() {
    return (files.get(this.fsName) || "").length;
  }
  write(text) {
    files.set(this.fsName, text);
  }
  open() {
    return true;
  }
  close() {}
  remove() {
    return files.delete(this.fsName);
  }
  copy(path) {
    if (files.has(path)) throw Error("overwrite");
    files.set(path, files.get(this.fsName));
    return true;
  }
}
const DocumentColorSpace = { RGB: "RGB", CMYK: "CMYK" },
  CoordinateSystem = { ARTBOARDCOORDINATESYSTEM: "ab" };
const PointType = { CORNER: 1, SMOOTH: 2 },
  ZOrderMethod = { BRINGTOFRONT: 0 },
  ElementPlacement = { PLACEATBEGINNING: 0 };
const UserInteractionLevel = { DONTDISPLAYALERTS: "off" },
  TextType = { POINTTEXT: "point", AREATEXT: "area" };
const SaveOptions = { DONOTSAVECHANGES: 1 },
  ExportType = { PNG24: 1 },
  Justification = { LEFT: 1 };
class ExportOptionsPNG24 {}
class IllustratorSaveOptions {}
class RGBColor {
  constructor() {
    this.typename = "RGBColor";
  }
}
const textFont = { family: "Pretendard", style: "ExtraBold", name: "Pretendard-ExtraBold" };
const fontList = flags.noFont ? [] : [textFont];
fontList.getByName = (name) => {
  if (!fontList.length || name !== textFont.name) throw Error("no font");
  return textFont;
};
function drop(a, o) {
  const i = a.indexOf(o);
  if (i >= 0) a.splice(i, 1);
}
function coords(b) {
  return [b.x, -b.y, b.x + b.width, -b.y - b.height];
}
class Item {
  constructor(parent, typename) {
    Object.assign(this, {
      parent,
      typename,
      name: "",
      opacity: 100,
      hidden: false,
      locked: false,
      uuid: "sim-" + ++counter,
      editable: true,
    });
    parent.pageItems.unshift(this);
  }
  move(parent) {
    drop(this.parent.pageItems, this);
    this.parent = parent;
    parent.pageItems.unshift(this);
  }
  remove() {
    drop(this.parent.pageItems, this);
  }
  get visibleBounds() {
    return this.geometricBounds;
  }
}
class Path extends Item {
  constructor(parent) {
    super(parent, "PathItem");
    this.pathPoints = [];
    this.pathPoints.add = () => {
      const p = {};
      this.pathPoints.push(p);
      return p;
    };
  }
  get geometricBounds() {
    if (this.rect) return coords(this.rect);
    const a = this.pathPoints,
      xy = (p) => p[0] + "," + -p[1];
    let d = "M" + xy(a[0].anchor);
    for (let i = 0; i < a.length; i++) {
      const b = a[(i + 1) % a.length];
      d += "C" + xy(a[i].rightDirection) + " " + xy(b.leftDirection) + " " + xy(b.anchor);
    }
    return coords(curveBox(d + "Z", app.activeDocument.width, app.activeDocument.height));
  }
}
class Group extends Item {
  constructor(parent) {
    super(parent, "GroupItem");
    this.pageItems = [];
    this.clipped = false;
  }
  get geometricBounds() {
    const data = this.pageItems.map((item) => item.geometricBounds);
    if (!data.length) throw Error("Empty mock group");
    return [
      Math.min(...data.map((box) => box[0])),
      Math.max(...data.map((box) => box[1])),
      Math.max(...data.map((box) => box[2])),
      Math.min(...data.map((box) => box[3])),
    ];
  }
}
class Text extends Item {
  constructor(parent) {
    super(parent, "TextFrame");
    this.kind = TextType.POINTTEXT;
    this.x = 0;
    this.y = 0;
    this.contents = "";
    this.textRange = { characterAttributes: { autoLeading: true }, paragraphAttributes: {} };
  }
  get characters() {
    return [...this.contents].map((_, i) =>
      flags.substitute && i === 1
        ? { characterAttributes: { ...this.textRange.characterAttributes, textFont: { name: "Other" } } }
        : this.textRange
    );
  }
  get box() {
    const a = this.textRange.characterAttributes;
    const m = measure(this.contents, a.size, a.tracking);
    const scale = flags.largeDrift ? 1.1 : flags.smallDrift ? 1.01 : 1;
    return { x: this.x + 1, y: this.y + 2, width: m.width * scale, height: m.height * scale };
  }
  get geometricBounds() {
    const box = this.box;
    return coords({ x: this.x, y: this.y, width: box.width + 2, height: box.height + 4 });
  }
  translate(dx, dy) {
    this.x += dx;
    this.y -= dy;
  }
  duplicate() {
    const t = new Text(this.parent);
    Object.assign(t, {
      contents: this.contents,
      x: this.x,
      y: this.y,
      textRange: JSON.parse(JSON.stringify(this.textRange)),
    });
    return t;
  }
  createOutline() {
    if (flags.badOutline) throw Error("outline failed");
    const g = new Group(this.parent);
    const p = new Path(g);
    p.rect = this.box;
    this.remove();
    return g;
  }
}
class Layer {
  constructor(doc) {
    Object.assign(this, {
      parent: doc,
      name: "레이어 1",
      typename: "Layer",
      pageItems: [],
      layers: [],
      locked: false,
      visible: true,
    });
    this.pathItems = {
      add: () => {
        if (flags.pathFailure) throw Error("path error");
        return new Path(this);
      },
      rectangle: (top, x, width, height) => {
        const p = new Path(this);
        p.closed = true;
        p.rect = { x, y: -top, width, height };
        for (let i = 0; i < 4; i++) p.pathPoints.add();
        return p;
      },
    };
    this.groupItems = { add: () => new Group(this) };
    this.textFrames = { add: () => new Text(this) };
    doc.layers.unshift(this);
  }
  zOrder() {
    drop(this.parent.layers, this);
    this.parent.layers.unshift(this);
  }
}
function flatten(parent) {
  return parent.pageItems.flatMap((p) => [p, ...(p.typename === "GroupItem" ? flatten(p) : [])]);
}
function pack(it) {
  const { parent, pageItems, ...props } = it;
  return { ...props, children: pageItems?.map(pack) };
}
function unpack(parent, spec) {
  const ctor = { GroupItem: Group, PathItem: Path, TextFrame: Text }[spec.typename];
  const it = new ctor(parent);
  const { children, ...properties } = spec;
  Object.assign(it, properties);
  if (children) for (const child of [...children].reverse()) unpack(it, child);
  return it;
}
class Doc {
  constructor(mode, width, height) {
    Object.assign(this, {
      documentColorSpace: mode,
      width,
      height,
      name: "new",
      layers: [],
      swatches: [],
      symbols: [],
      placedItems: [],
      rasterItems: [],
      saved: false,
    });
    this.artboards = [{ artboardRect: [0, 0, width, -height] }];
    this.artboards.setActiveArtboardIndex = () => {};
    this.artboards.getActiveArtboardIndex = () => 0;
    this.layers.add = () => new Layer(this);
    this.layers.add();
    app.documents.push(this);
  }
  get pageItems() {
    return this.layers.flatMap(flatten);
  }
  get pathItems() {
    return this.pageItems.filter((i) => i.typename === "PathItem");
  }
  get textFrames() {
    return this.pageItems.filter((i) => i.typename === "TextFrame");
  }
  saveAs(file) {
    if (file.exists) throw Error("would overwrite");
    this.fullName = file;
    this.name = file.fsName.split("/").pop();
    this.saved = true;
    saves.push(file.fsName);
    const layers = this.layers.map((l) => ({ name: l.name, items: l.pageItems.map(pack) }));
    if (!flags.missingFile) file.write(JSON.stringify({ width: this.width, height: this.height, layers }));
  }
  close() {
    closed.push(this.fullName.fsName);
    drop(app.documents, this);
  }
  exportFile(file, kind, opts) {
    if (kind !== ExportType.PNG24 || file.exists || !opts.artBoardClipping) throw Error("unsafe export");
    exportsLog.push(file.fsName);
    file.write("virtual");
  }
}
const app = {
  name: "Illustrator DOM simulation",
  version: "30.0",
  documents: [],
  coordinateSystem: "original",
  userInteractionLevel: "normal",
  get activeDocument() {
    return this.documents[0];
  },
  textFonts: fontList,
  redraw() {},
  open(file) {
    const data = JSON.parse(files.get(file.fsName));
    const d = new Doc("RGB", data.width, data.height);
    d.layers.length = 0;
    for (const l of data.layers.reverse()) {
      const layer = d.layers.add();
      layer.name = l.name;
      for (const item of l.items.reverse()) unpack(layer, item);
    }
    d.fullName = file;
    d.name = file.fsName.split("/").pop();
    d.saved = true;
    if (flags.lostId && d.textFrames[0]) d.textFrames[0].uuid = "changed";
    if (flags.duplicate && d.textFrames[0]) d.textFrames[0].duplicate().name = d.textFrames[0].name;
    if (flags.badText && d.textFrames[0]) d.textFrames[0].contents = "다른치과";
    return d;
  },
};
app.documents.add = (...args) => new Doc(...args);
if (flags.open) app.documents.push({ name: "고객 작업", saved: false });
if (flags.existing) dirs.add("/proof/v001");
