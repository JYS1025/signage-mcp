/* Runs after illustrator-dom.js. Files and Illustrator windows exist in memory only. */
Object.defineProperty(app, "activeDocument", {
  get() {
    return this.documents.at(-1);
  },
});
Object.defineProperty(File.prototype, "modified", {
  get() {
    return new Date(1750000000000);
  },
});
CoordinateSystem.DOCUMENTCOORDINATESYSTEM = "document";
const Transformation = { CENTER: 0 };
const TextOrientation = { HORIZONTAL: "horizontal", VERTICAL: "vertical" };
Text.prototype.orientation = TextOrientation.HORIZONTAL;
Folder.selectDialog = () => (flags.skipFolder ? null : new Folder("/proof"));
function assertGroup(ok) {
  if (!ok) throw Error("Unexpected mock group type");
}
function transformPaths(group, visit) {
  for (const item of group.pageItems) {
    if (item.typename === "GroupItem") transformPaths(item, visit);
    else {
      assertGroup(item.typename === "PathItem");
      if (item.rect) {
        const [x0, y0] = visit([item.rect.x, -item.rect.y]);
        const [x1, y1] = visit([item.rect.x + item.rect.width, -item.rect.y - item.rect.height]);
        item.rect = { x: x0, y: -y0, width: x1 - x0, height: y0 - y1 };
      } else {
        for (const point of item.pathPoints)
          for (const field of ["anchor", "leftDirection", "rightDirection"]) point[field] = visit(point[field]);
      }
    }
  }
}
Group.prototype.resize = function (w, h) {
  const [l, t, r, b] = this.geometricBounds,
    cx = (l + r) / 2,
    cy = (t + b) / 2;
  transformPaths(this, ([x, y]) => [cx + ((x - cx) * w) / 100, cy + ((y - cy) * h) / 100]);
};
Group.prototype.translate = function (dx, dy) {
  transformPaths(this, ([x, y]) => [x + dx, y + dy]);
};
Path.prototype.translate = function (x, y) {
  this.rect.x += x;
  this.rect.y -= y;
};
Path.prototype.resize = function (w, h) {
  this.rect.width *= w / 100;
  this.rect.height *= h / 100;
};
let questions = [],
  dialogCount = 0;
function confirm(message, noAsDefault) {
  if (noAsDefault !== true) throw Error("확인 기본값 오류");
  dialogCount++;
  questions.push(message.split("\n"));
  if (flags.cancel === dialogCount) return false;
  if (flags.switchOnConfirm) app.documents.reverse();
  if (flags.dirtyOnConfirm) work.saved = false;
  return true;
}
class Control {
  constructor(type, text, info = {}) {
    Object.assign(this, { type, text, info, items: [], preferredSize: {}, enabled: true, value: false });
  }
  add(type, bounds, text, info) {
    const c = new Control(type, text, info);
    this.items.push(c);
    return c;
  }
  set selection(index) {
    this.index = index;
  }
  get selection() {
    return { index: this.index };
  }
  close(code) {
    this.return = code;
  }
}
class Window extends Control {
  constructor(type, title) {
    super(type, title);
  }
  show() {
    dialogCount++;
    questions.push(this.items.filter((i) => i.type === "statictext").map((i) => i.text));
    if (flags.cancel === dialogCount) return 2;
    if (this.text.includes("선택한 항목 수정")) {
      const fields = this.items.flatMap((i) => i.items.filter((k) => k.type === "edittext"));
      fields[0].text = flags.menuValue || "105";
    }
    if (flags.switchOnConfirm) app.documents.reverse();
    if (flags.dirtyOnConfirm) work.saved = false;
    this.items.at(-1).items.at(-1).onClick();
    return this.return;
  }
}
const preexisting = { name: "다른 작업", saved: false };
app.documents.push(preexisting);
const work = new Doc("RGB", 1200, 300);
work.typename = "Document";
const layer = work.layers[0];
function typeIn(val, x, y, size) {
  const frame = new Text(layer);
  frame.name = "같은 이름";
  frame.contents = val;
  frame.x = x;
  frame.y = y;
  frame.textRange.characterAttributes = {
    size,
    tracking: 0,
    textFont,
    fillColor: { typename: "RGBColor", red: 30, green: 51, blue: 88 },
  };
  return frame;
}
const logo = layer.pathItems.rectangle(-100, 48, 86, 100);
const business = typeIn("서울바른치과", 200, 80, 112);
const phone = typeIn("02-0000-0000", 900, 120, 28);
const background = layer.pathItems.rectangle(0, 0, 1200, 300);
background.locked = true;
const file = new File("/source/원본.ai");
work.saveAs(file);
saves.length = 0;
work.selection = [business];
const untouched = files.get(file.fsName);
const loaded = app.open.bind(app);
app.open = (f) => {
  if (flags.wrongSource) return work;
  const doc = loaded(f);
  if (flags.samePath) doc.fullName = file;
  if (flags.wrongScale) doc.artboards[0].artboardRect = [0, 0, 600, -150];
  if (flags.shiftSibling) {
    const frame = doc.textFrames.find((x) => x.uuid === business.uuid);
    frame.translate = (x, y) => {
      frame.x += x;
      frame.y -= y;
      doc.textFrames.find((k) => k.uuid === phone.uuid).x += 5;
    };
  }
  return doc;
};
