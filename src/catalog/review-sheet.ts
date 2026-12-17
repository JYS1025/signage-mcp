import { lstatSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { Resvg } from "@resvg/resvg-js";
import { PNG } from "pngjs";
import { hash, readLocal, safeDir } from "../checkpoint.js";
import { DeskError } from "../errors.js";
import { shape } from "../font.js";
import { analyzePixels, labels, sameExport, type Board, type Measured } from "./features.js";
import type { Focus } from "./lab.js";

export const limit = 40;
const maxBytes = 12 * 1024 ** 2;
const options = { font: { loadSystemFonts: false } };
type Card = { n: number; sha: string; board: Board };
type Image = { name: string; sha: string; bytes: Buffer };
export const changed = () =>
  new DeskError("검토 중에 자료나 결과가 바뀌었어요. 이전 검토를 취소하고 새 검토표를 만드세요.");

function scan(folder: string, onImage?: (img: Image) => void) {
  const dir = safeDir(folder);
  const names = readdirSync(dir)
    .filter((n) => !n.startsWith(".") && /\.png$/i.test(n))
    .sort();
  if (!names.length || names.length > limit)
    throw new DeskError("해당 업종 폴더에 가로형 PNG 사본을 1~40장만 넣어 주세요. 하위 폴더는 읽지 않아요.");
  let total = 0;
  const stamps = names.map((name) => {
    const p = join(dir, name);
    const info = lstatSync(p);
    if (
      !info.isFile() ||
      info.nlink !== 1 ||
      info.size > maxBytes ||
      info.size === 0 ||
      (total += info.size) > 200 * 1024 ** 2
    )
      throw new DeskError(
        "일반 PNG 사본만 사용해 주세요. 파일당 12MiB, 한 폴더 200MiB까지입니다. 링크는 사용할 수 없어요."
      );
    const bytes = readLocal(p, maxBytes);
    const end = lstatSync(p);
    if (
      !end.isFile() ||
      end.ino !== info.ino ||
      end.dev !== info.dev ||
      end.size !== bytes.length ||
      end.mtimeMs !== info.mtimeMs
    )
      throw changed();
    const sha = hash(bytes);
    onImage?.({ name, sha, bytes });
    return [name, sha];
  });
  return hash(JSON.stringify(stamps));
}
export function inputStamp(folder: string) {
  return scan(folder);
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

export function reviewSet(folder: string, scope: Focus, examples: Measured[]) {
  const cards: Card[] = [];
  const log: string[] = [];
  const stamp = scan(folder, ({ name, bytes, sha }) => {
    const label = name.normalize("NFC").replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, " ");
    let item: Board | string;
    try {
      item = decode(bytes, scope);
    } catch {
      item = "읽지 못한 PNG";
    }
    if (typeof item === "string") {
      log.push("제외    " + label + "    " + item);
      return;
    }
    const measured = item.observed;
    if (examples.some((e) => sameExport(e, measured))) {
      log.push("제외    " + label + "    내장 연습 자료와 중복");
      return;
    }
    if (cards.some((c) => c.sha === sha || sameExport(c.board.observed, measured))) {
      log.push("제외    " + label + "    앞선 그림과 중복 추정");
      return;
    }
    const n = cards.length + 1;
    cards.push({ n, sha, board: item });
    log.push(String(n).padStart(2, "0") + "번    " + label);
  });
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
  const stride = 316;
  const height = 228 + cards.length * stride;
  box(0, 0, 1320, height, "#F0F5F6");
  text(42, 34, 42, groupLabel(scope) + "    " + page + " / " + pages, navy, 790);
  text(884, 40, 34, code ? "검토번호  " + code : "자료 부족 · 보류", teal);
  text(42, 103, 28, "초록 테두리가 상호만 감싸는지, 업종과 오른쪽 설명이 맞는지 확인하세요.");
  text(42, 145, 26, "고객 정보가 없는 서로 다른 작업만 골라 주세요. 이 그림은 채팅에 첨부하지 마세요.", teal);
  cards.forEach(({ n, board: b }, i) => {
    const y = 201 + stride * i;
    box(30, y, 1260, 294, "#FFFFFF", "#D4E2E5", 2, 14);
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
