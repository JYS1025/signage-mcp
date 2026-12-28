import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { Resvg } from "@resvg/resvg-js";
import { PNG } from "pngjs";
import { hash, safeDir } from "../checkpoint.js";
import { DeskError } from "../errors.js";
import { shape } from "../font.js";
import { analyzePixels, labels, sameExport, type Board, type Measured } from "./features.js";
import { attachStructure, fromNative, structureLabel, type NativePage, type Structure } from "./artwork.js";
import { readOutput } from "./artwork-reader.js";
import type { Focus } from "./lab.js";

export const limit = 40;
export type ReviewFormat = "png" | "ai" | "pdf" | "illustrator";
type SourceFile = { name: string; sha: string; size: number };
const options = { font: { loadSystemFonts: false } };
export type Card = { n: number; sha: string; board: Board; format: "ai" | "pdf" | "png"; structure?: Structure };
export const changed = () =>
  new DeskError("검토 중에 자료나 결과가 바뀌었어요. 이전 검토를 취소하고 새 검토표를 만드세요.");

function readInput(path: string, max: number) {
  const prior = lstatSync(path);
  if (!prior.isFile() || prior.nlink !== 1 || !prior.size || prior.size > max)
    throw new DeskError(
      "일반 사본만 사용해 주세요. 파일당 PNG 12MiB, AI·PDF 96MiB까지입니다. 링크는 사용할 수 없어요."
    );
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const same = (s: typeof prior) =>
      s.isFile() &&
      s.nlink === 1 &&
      s.ino === prior.ino &&
      s.dev === prior.dev &&
      s.size === prior.size &&
      s.mtimeMs === prior.mtimeMs &&
      s.ctimeMs === prior.ctimeMs;
    if (!same(fstatSync(fd))) throw changed();
    const bytes = readFileSync(fd);
    if (bytes.length !== prior.size || !same(fstatSync(fd)) || !same(lstatSync(path))) throw changed();
    return bytes;
  } finally {
    closeSync(fd);
  }
}
function scan(folder: string, format: ReviewFormat, onRead?: (item: SourceFile, bytes: Buffer) => void) {
  const dir = safeDir(folder),
    ext = format === "illustrator" ? "ai" : format;
  const names = readdirSync(dir)
    .filter((n) => !n.startsWith(".") && n.toLowerCase().endsWith("." + ext))
    .sort();
  const count = format === "illustrator" ? 12 : limit;
  if (!names.length || names.length > count)
    throw new DeskError(
      "해당 업종 폴더에 가로형 " +
        ext.toUpperCase() +
        " 사본을 1~" +
        count +
        "개만 넣어 주세요. 하위 폴더는 읽지 않아요."
    );
  let total = 0;
  const inputs: SourceFile[] = [];
  const stamps = names.map((name) => {
    const bytes = readInput(join(dir, name), (ext === "png" ? 12 : 96) * 1024 ** 2);
    if ((total += bytes.length) > (ext === "png" ? 200 : 400) * 1024 ** 2)
      throw new DeskError("한 폴더에 PNG 200MiB 또는 AI·PDF 400MiB 이내로 나눠 주세요.");
    const sha = hash(bytes);
    const file = { name, sha, size: bytes.length };
    inputs.push(file);
    onRead?.(file, bytes);
    return [name, sha];
  });
  return { stamp: hash(JSON.stringify(stamps)), inputs, dir };
}
export function inputStamp(folder: string, format: ReviewFormat = "png") {
  return scan(folder, format).stamp;
}
function decode(bytes: Buffer, scope: Focus): Board | string {
  if (
    bytes.length < 45 ||
    bytes.toString("hex", 0, 8) !== "89504e470d0a1a0a" ||
    bytes.readUInt32BE(8) !== 13 ||
    bytes.toString("latin1", 12, 16) !== "IHDR" ||
    bytes[24] !== 8 ||
    ![2, 6].includes(bytes[25]!) ||
    bytes[28] !== 0
  )
    return "일반 RGB PNG로 다시 내보내세요.";
  const width = bytes.readUInt32BE(16),
    height = bytes.readUInt32BE(20);
  if (width * height > 12_000_000 || height < 60 || width < 300 || width / height < 2.8 || width / height > 7)
    return "크기 확인 · 최소 300 × 60px, 최대 1,200만 화소, 가로가 세로의 2.8~7배";
  // Require one header and a single static PNG. Keep all original bytes and metadata out of the sheet.
  for (let p = 8; p < bytes.length; ) {
    if (p + 12 > bytes.length) return "잘린 PNG";
    const len = bytes.readUInt32BE(p),
      type = bytes.toString("latin1", p + 4, p + 8);
    if ((type === "IHDR" && p !== 8) || type === "acTL" || (type === "IEND" && p + 12 !== bytes.length))
      return "정지 PNG 한 장만 사용하세요.";
    p += len + 12;
    if (p > bytes.length) return "잘린 PNG";
  }
  const raw = PNG.sync.read(bytes, { checkCRC: true });
  // Downsample onto white without passing filenames, metadata or SVG to the renderer.
  const w = Math.min(1200, width),
    h = Math.round((height * w) / width),
    data = Buffer.alloc(w * h * 4, 255);
  for (let y = 0; y < h; y++) {
    const top = Math.floor((y * height) / h),
      bottom = Math.floor(((y + 1) * height) / h);
    for (let x = 0; x < w; x++) {
      const left = Math.floor((x * width) / w),
        right = Math.floor(((x + 1) * width) / w);
      const weight = 255 * (right - left) * (bottom - top);
      const out = 4 * (y * w + x);
      for (let channel = 0; channel < 3; channel++) {
        let ink = 0;
        for (let sy = top; sy < bottom; sy++)
          for (let sx = left; sx < right; sx++) {
            const i = 4 * (sy * width + sx);
            ink += (255 - raw.data[i + channel]!) * raw.data[i + 3]!;
          }
        data[out + channel] = Math.round(255 - ink / weight);
      }
    }
  }
  const features = analyzePixels(w, h, data, { width, height, unit: "px" }, "");
  if (!features.estimated.title) return "상호 영역을 찾지 못했어요. 간판 한 면만 보이게 내보내세요.";
  const preview = PNG.sync.write({ width: w, height: h, data } as PNG);
  return {
    ...features,
    page: 1,
    preview,
    estimated: { ...features.estimated, category: scope.category, kind: scope.kind ?? "unknown" },
    basis: [...features.basis, "requested-group"],
  };
}

function collect(scope: Focus, examples: Measured[], format: Card["format"]) {
  const cards: Card[] = [];
  const log: string[] = [];
  const add = (source: SourceFile, item: Board | string, info?: Structure) => {
    const name = source.name.normalize("NFC").replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, " ");
    const label = name + (info ? "    " + info.page + "/" + info.pages : "");
    const exclude = (reason: string) => {
      log.push("제외    " + label + "    " + reason);
    };
    if (typeof item === "string") return exclude(item);
    const measured = item.observed;
    if (measured.ratio < 2.8 || measured.ratio > 7)
      return exclude("가로세로비가 2.8~7인 간판 한 면만 사용하세요.");
    if (!item.estimated.title) return exclude("상호 영역을 찾지 못했어요. 간판 한 면만 보이게 준비하세요.");
    if (examples.some((e) => sameExport(e, measured))) return exclude("내장 연습 자료와 중복");
    if (cards.some((c) => sameExport(c.board.observed, measured))) return exclude("앞선 그림과 중복 추정");
    if (cards.length >= limit) throw new DeskError("검토할 면이 40장을 넘었어요. 사본을 나눠서 다시 준비하세요.");
    const n = cards.length + 1;
    if (info) {
      item.estimated = { ...item.estimated, category: scope.category, kind: scope.kind ?? "unknown" };
      item.basis.push("requested-group");
      attachStructure(item, info);
    }
    cards.push({ n, sha: source.sha, board: item, format, structure: info });
    log.push(
      String(n).padStart(2, "0") + "번    " + label + (info ? "\n        " + structureLabel(item, info) : "")
    );
  };
  return { cards, log, add };
}

export function reviewSet(folder: string, scope: Focus, examples: Measured[]) {
  const { cards, log, add } = collect(scope, examples, "png");
  const { stamp } = scan(folder, "png", (file, bytes) => {
    let item: Board | string;
    try {
      item = decode(bytes, scope);
    } catch {
      item = "읽지 못한 PNG";
    }
    add(file, item);
  });
  return { stamp, cards, log };
}

export type DrawingReader = (
  files: { path: string; bytes: number }[]
) => Promise<{ info: NativePage; preview: Buffer }[] | null>;
export async function drawingSet(
  folder: string,
  scope: Focus,
  examples: Measured[],
  format: Exclude<ReviewFormat, "png">,
  native?: DrawingReader
) {
  const { cards, log, add } = collect(scope, examples, format === "pdf" ? "pdf" : "ai");
  const { stamp, inputs, dir } = scan(folder, format);
  if (format === "illustrator") {
    if (!native) throw new DeskError("이 학습판에서 Illustrator 연결을 확인하세요.");
    const results = await native(inputs.map((f) => ({ path: join(dir, f.name), bytes: f.size })));
    if (!results) return null;
    if (results.length !== inputs.length || new Set(results.map((r) => r.info.index)).size !== inputs.length)
      throw changed();
    for (const { info, preview } of results.sort((a, b) => a.info.index - b.info.index)) {
      const details = fromNative(info);
      const board = decode(preview, scope);
      if (typeof board !== "string") {
        board.page = info.page;
        const ratio = info.widthPt / info.heightPt;
        if (Math.abs(board.observed.width / ratio - board.observed.height) > 2) throw changed();
        board.observed = { ...board.observed, ratio, width: info.widthPt, height: info.heightPt, unit: "ai-pt" };
      }
      add(inputs[info.index]!, board, details);
    }
  } else {
    const deadline = Date.now() + 110000;
    let seenPages = 0;
    for (const file of inputs) {
      const remaining = deadline - Date.now();
      if (remaining < 1000) throw new DeskError("검토 시간이 길어 중단했어요. 사본을 나눠서 준비하세요.");
      const bytes = readInput(join(dir, file.name), 96 * 1024 ** 2);
      if (hash(bytes) !== file.sha) throw changed();
      const output = await readOutput(bytes, Math.min(remaining, 20000)).catch(() => null);
      if (!output) {
        add(
          file,
          format === "ai"
            ? "PDF 호환 내용이 없거나 읽을 수 없는 AI입니다. Illustrator에서 사본을 열어 객체 검토를 요청하거나 PDF 호환 파일 만들기를 켜고 사본을 저장하세요."
            : "읽을 수 없는 PDF입니다. 암호, 파일 손상, 24쪽 제한과 처리 시간을 확인하세요."
        );
        continue;
      }
      seenPages += output.length;
      if (seenPages > limit) throw new DeskError("출력면이 40장을 넘었어요. 사본을 나눠서 준비하세요.");
      for (const { board, structure } of output) add(file, board, structure);
    }
  }
  if (inputStamp(folder, format) !== stamp) throw changed();
  return { stamp, cards, log };
}
export function groupLabel(s: Focus) {
  return labels.category[s.category] + " · " + labels.kind[s.kind ?? "unknown"];
}

// Render local, static evidence sheets. The source image is always a re-encoded bitmap.
export function sheet(cards: Card[], scope: Focus, code: number, page: number, pages: number) {
  const navy = "#102D4A",
    teal = "#006961";
  const content: string[] = [];
  const text = (x: number, y: number, size: number, s: string, ink = navy, max = 1270 - x) => {
    const t = shape(s, size, 0);
    const z = Math.min(1, max / t.width) * t.scale;
    const paths = t.glyphs.map((g) => `<path transform="translate(${g.x} ${g.y})" d="${g.d}"/>`).join("");
    const transform = `translate(${x} ${y}) scale(${z} ${-z}) translate(${-t.minX} ${-t.maxY})`;
    content.push(`<g fill="${ink}" transform="${transform}">${paths}</g>`);
  };
  const box = (x: number, y: number, w: number, h: number, fill: string, stroke = "none", weight = 0, rx = 0) =>
    content.push(
      `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${weight}"/>`
    );
  const drawing = cards.some((c) => !!c.structure);
  const stride = drawing ? 353 : 316;
  const height = 228 + cards.length * stride;
  box(0, 0, 1320, height, "#F0F5F6");
  text(42, 34, 42, groupLabel(scope) + "    " + page + " / " + pages, navy, 790);
  text(884, 40, 34, code ? "검토번호  " + code : "자료 부족 · 보류", teal);
  text(42, 103, 28, "초록 테두리가 상호만 감싸는지, 업종과 오른쪽 설명이 맞는지 확인하세요.");
  text(42, 145, 26, "고객 정보가 없는 서로 다른 작업만 골라 주세요. 이 그림은 채팅에 첨부하지 마세요.", teal);
  cards.forEach(({ n, board: b, structure }, i) => {
    const y = 201 + stride * i;
    box(30, y, 1260, stride - 22, "#FFFFFF", "#D4E2E5", 2, 14);
    const w = Math.min(860, 246 * b.observed.ratio);
    const h = w / b.observed.ratio,
      x = 58 + (860 - w) / 2,
      top = y + (294 - h) / 2;
    box(x - 1, top - 1, w + 2, h + 2, "#FFFFFF", "#B4C8CF", 2);
    content.push(
      `<image x="${x}" y="${top}" width="${w}" height="${h}" preserveAspectRatio="none" xlink:href="data:image/png;base64,${b.preview.toString("base64")}"/>`
    );
    const [l, t, tw, th] = b.estimated.title!;
    for (const [stroke, width] of [
      ["#FFFFFF", 8],
      ["#00815E", 4],
    ] as const)
      box(x + l * w - 3, top + t * h - 3, tw * w + 6, th * h + 6, "none", stroke, width, 2);
    text(957, y + 25, 40, String(n).padStart(2, "0") + "번", teal);
    if (structure) {
      const s = b.observed.titleStyle;
      text(
        1072,
        y + 36,
        21,
        (structure.source === "pdf" ? "PDF" : "AI") + " " + structure.page + " / " + structure.pages + "면",
        teal
      );
      const detail = s
        ? "상호와 겹친 문자    " +
          (s.font ?? "글꼴 미확인") +
          "   ·   글자 크기 비율 " +
          (s.typeRatio * 100).toFixed(1) +
          "%" +
          (s.tracking === undefined ? "" : "   ·   자간 " + s.tracking)
        : "상호의 문자 서식 미확인    ·    배치와 색을 검토할 수 있습니다.";
      text(58, y + 285, 23, detail, navy, 1190);
    }
    text(957, y + 88, 25, labels.logo[b.estimated.logo]);
    text(957, y + 130, 25, labels.mood[b.estimated.mood] + " · " + labels.tone[b.observed.tone]);
    text(957, y + 172, 25, "상호 너비 " + Math.round(tw * 100) + "% · 높이 " + Math.round(th * 100) + "%");
    text(957, y + 215, 24, b.observed.validPalette ? labels.tint[b.observed.tint] : "색 확인 보류");
    if (b.observed.validPalette)
      [b.observed.colors.background, b.observed.colors.primary, b.observed.colors.accent].forEach((c, j) => {
        if (c) box(957 + 94 * j, y + 251, 83, 23, c, "#AABFC4", 1, 4);
      });
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1320" height="${height}">${content.join("")}</svg>`;
  return new Resvg(svg, options).render().asPng();
}
