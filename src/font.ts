import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { create, type Font } from "fontkit";

const name = "Pretendard-ExtraBold";
const sha = "c35fe941b7568d52a96010561540e47f9d3948dfde66ba25bc1908233e0a40cd";
let cached: Font | undefined;
function getFont() {
  if (!cached) {
    const bytes = readFileSync(new URL("../../assets/fonts/Pretendard-ExtraBold.otf", import.meta.url));
    if (createHash("sha256").update(bytes).digest("hex") !== sha) throw Error("번들 글꼴 해시 불일치");
    const f = create(bytes);
    if (!("layout" in f) || f.postscriptName !== name) throw Error("번들 글꼴의 PostScript 이름이 다릅니다.");
    cached = f;
  }
  return cached;
}

export function shape(text: string, fontSize: number, tracking: number) {
  const f = getFont();
  if (!text.trim() || !Number.isFinite(tracking) || !Number.isFinite(fontSize) || fontSize <= 0)
    throw Error("유효하지 않은 텍스트 크기 또는 내용");
  for (const c of text) if (!f.hasGlyphForCodePoint(c.codePointAt(0)!)) throw Error("글리프 없음 " + c);
  const run = f.layout(text);
  const scale = fontSize / f.unitsPerEm;
  const spacing = (tracking * f.unitsPerEm) / 1000;
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity,
    x = 0,
    y = 0;
  const glyphs = run.glyphs.map((g, i) => {
    if (!g.id) throw Error("글리프 대체 발생");
    const p = run.positions[i]!;
    const gx = x + p.xOffset,
      gy = y + p.yOffset;
    if (g.bbox.maxX > g.bbox.minX && g.bbox.maxY > g.bbox.minY) {
      minX = Math.min(minX, gx + g.bbox.minX);
      minY = Math.min(minY, gy + g.bbox.minY);
      maxX = Math.max(maxX, gx + g.bbox.maxX);
      maxY = Math.max(maxY, gy + g.bbox.maxY);
    }
    x += p.xAdvance + spacing;
    y += p.yAdvance;
    return { id: g.id, x: gx, y: gy, d: g.path.toSVG() };
  });
  const width = (maxX - minX) * scale,
    height = (maxY - minY) * scale;
  if (![width, height].every((v) => Number.isFinite(v) && v > 0)) throw Error("빈 글리프 외곽");
  return {
    font: name,
    sha256: sha,
    fontSize,
    tracking,
    scale,
    glyphs,
    minX,
    maxY,
    width,
    height,
    advance: (x - spacing) * scale,
  };
}

export type Box = { x: number; y: number; width: number; height: number };
export function fit(text: string, slot: Box, tracking: number, fraction: number) {
  const unit = shape(text, 1, tracking);
  const fontSize = Math.min(slot.width / unit.width, slot.height / unit.height) * fraction;
  if (fontSize < 1 || fontSize > 1296) throw Error("글자 크기가 1~1,296pt를 벗어납니다. 축척을 조정해 주세요.");
  const ink = shape(text, fontSize, tracking);
  const bounds = {
    x: slot.x + (slot.width - ink.width) / 2,
    y: slot.y + (slot.height - ink.height) / 2,
    width: ink.width,
    height: ink.height,
  };
  return { bounds, fontSize, tracking };
}
