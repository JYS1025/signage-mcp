import { createCanvas, loadImage, type Canvas } from "@napi-rs/canvas";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { analyzePixels, type Board, type } from "./features.js";
import { DeskError } from "../errors.js";
export type { Board } from "./features.js";
const invalid = () => new DeskError("지원하는 미리보기 형식이 아니거나 해상도가 너무 큽니다.");
export const maxFile = 96 * 1024 * 1024;
function jpegSize(b: Buffer) {
  if (b[0] !== 255 || b[1] !== 216) throw invalid();
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i++] !== 255) throw invalid();
    while (b[i] === 255) i++;
    const marker = b[i++]!;
    const len = b.readUInt16BE(i);
    if (len < 2 || i + len > b.length) throw invalid();
    if ([192, 193, 194].includes(marker) && len >= 8)
      return [b.readUInt16BE(i + 5), b.readUInt16BE(i + 3)] as const;
    if (marker === 218 || marker === 217) break;
    i += len;
  }
  throw invalid();
}
function pngSize(b: Buffer) {
  if (b.length < 33 || b.subarray(0, 16).toString("hex") !== "89504e470d0a1a0a0000000d49484452") throw invalid();
  return [b.readUInt32BE(16), b.readUInt32BE(20)] as const;
}
function thumbnail(w: number, h: number) {
  if (!Number.isFinite(w * h) || Math.min(w, h) < 1 || Math.max(w / h, h / w) > 50) throw invalid();
  const scale = 900 / Math.max(w, h);
  const canvas = createCanvas(Math.round(w * scale), Math.round(h * scale));
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = "high";
  return { canvas, ctx, scale };
}
function record(
  canvas: Canvas,
  size: { width: number; height: number; unit: "px" | "pdf-pt" },
  path: string,
  page: number,
  text = ""
): Board {
  const { width, height } = canvas;
  const data = canvas.getContext("2d").getImageData(0, 0, width, height).data;
  const preview = canvas.toBuffer("image/png");
  if (preview.length > 4 * 1024 * 1024) throw invalid();
  return { page, preview, ...analyzePixels(width, height, data, size, path, text) };
}

// Decode bytes only. No path, URL, remote font or action from a customer file is opened.
export async function decode(bytes: Buffer, format: z.infer<typeof type>, hint: string): Promise<Board[]> {
  if (!bytes.length || bytes.length > maxFile) throw invalid();
  if (format === "jpg" || format === "jpeg" || format === "png") {
    const [w, h] = format === "png" ? pngSize(bytes) : jpegSize(bytes);
    if (w * h > 36_000_000 || Math.max(w, h) > 30000 || Math.min(w, h) < 12) throw invalid();
    const img = await loadImage(bytes);
    if (Math.max(img.width, img.height) > 30000 || img.width * img.height > 36_000_000) throw invalid();
    const { canvas, ctx } = thumbnail(img.width, img.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return [record(canvas, { width: img.width, height: img.height, unit: "px" }, hint, 1)];
  }
  if (!bytes.subarray(0, 1024).includes("%PDF-")) throw invalid();
  // An AI file can contain a PDF-compatible representation. It is never treated as Illustrator DOM data.
  const pdf = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const root = fileURLToPath(new URL("./", import.meta.resolve("pdfjs-dist/package.json")));
  const loader = pdf.getDocument({
    data: new Uint8Array(bytes),
    disableFontFace: true,
    useSystemFonts: false,
    enableXfa: false,
    disableStream: true,
    disableAutoFetch: true,
    verbosity: 0,
    stopAtErrors: true,
    maxImageSize: 36_000_000,
    canvasMaxAreaInBytes: 128 * 1024 * 1024,
    standardFontDataUrl: root + "standard_fonts/",
    cMapUrl: root + "cmaps/",
    cMapPacked: true,
    wasmUrl: root + "wasm/",
    iccUrl: root + "iccs/",
  });
  try {
    const doc = await loader.promise;
    if (doc.numPages < 1 || doc.numPages > 24) throw invalid();
    const boards: Board[] = [];
    for (let page = 1; page <= doc.numPages; page++) {
      const p = await doc.getPage(page);
      const { width, height } = p.getViewport({ scale: 1 });
      const { canvas, ctx, scale } = thumbnail(width, height);
      const viewport = p.getViewport({ scale });
      await p.render({
        canvas: null,
        canvasContext: ctx as never,
        viewport,
        annotationMode: pdf.AnnotationMode.DISABLE,
      }).promise;
      const content = await p.getTextContent();
      const text = content.items
        .slice(0, 3000)
        .map((item) => ("str" in item ? item.str : ""))
        .join(" ")
        .slice(0, 12000);
      boards.push(record(canvas, { width, height, unit: "pdf-pt" }, hint, page, text));
      p.cleanup();
    }
    return boards;
  } finally {
    await loader.destroy();
  }
}
