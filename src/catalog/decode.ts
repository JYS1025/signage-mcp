import { createCanvas, loadImage, type Canvas } from "@napi-rs/canvas";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { analyzePixels, round, type Board, type } from "./features.js";
import { completeOutput, frame, safeFont, type Structure } from "./artwork.js";
import type { PDFPageProxy } from "pdfjs-dist/legacy/build/pdf.mjs";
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
  return (await decodePages(bytes, hint, false)).map((p) => p.board);
}

export type RenderedPage = { board: Board; structure: Structure };
export async function decodeArtwork(bytes: Buffer): Promise<RenderedPage[]> {
  if (!completeOutput(bytes)) throw invalid();
  const pages = await decodePages(bytes, "", true);
  return pages.map(({ board, structure }) => {
    if (!structure) throw invalid();
    return { board, structure };
  });
}

// The pinned PDF.js build exposes path extents in each constructPath operation.
// Keep only finite geometry. Skip form and transparency internals whose transforms
// are managed by a separate renderer, and never claim that clip paths are objects.
function pathGeometry(
  ops: Awaited<ReturnType<PDFPageProxy["getOperatorList"]>>,
  base: number[],
  pdf: typeof import("pdfjs-dist/legacy/build/pdf.mjs")
) {
  const { OPS, Util } = pdf;
  const pathBoxes: number[][] = [],
    stack: number[][] = [];
  let matrix = base,
    nested = 0;
  for (const [i, op] of ops.fnArray.entries()) {
    if (pathBoxes.length === 2000) break;
    if (op === OPS.paintFormXObjectBegin || op === OPS.beginGroup) {
      nested++;
      continue;
    }
    if (op === OPS.paintFormXObjectEnd || op === OPS.endGroup) {
      nested--;
      continue;
    }
    if (nested !== 0) continue;
    const args = ops.argsArray[i];
    if (op === OPS.save) stack.push(matrix);
    else if (op === OPS.restore) matrix = stack.pop() ?? base;
    else if (op === OPS.transform) matrix = Util.transform(matrix, args);
    else if (op === OPS.constructPath && args?.[2]?.length === 4) {
      const [l, t, r, b] = args[2];
      const [a, c, d, e, x, y] = matrix;
      const x0 = x! + Math.min(a! * l, a! * r) + Math.min(d! * t, d! * b);
      const y0 = y! + Math.min(c! * l, c! * r) + Math.min(e! * t, e! * b);
      const bounds = [
        x0,
        y0,
        Math.abs(a! * (r - l)) + Math.abs(d! * (b - t)),
        Math.abs(c! * (r - l)) + Math.abs(e! * (b - t)),
      ];
      if (bounds.every((n) => Number.isFinite(n) && Math.abs(n) < 1e7)) pathBoxes.push(bounds.map(round));
    }
  }
  return pathBoxes;
}

// PDF drawing commands are not Illustrator DOM objects. A subset prefix is not part of a font name.
async function outputStructure(
  p: PDFPageProxy,
  content: Awaited<ReturnType<PDFPageProxy["getTextContent"]>>,
  pages: number,
  pdf: typeof import("pdfjs-dist/legacy/build/pdf.mjs")
) {
  const { OPS } = pdf;
  const viewport = p.getViewport({ scale: 1 });
  const ops = await p.getOperatorList({ annotationMode: pdf.AnnotationMode.DISABLE });
  const { fnArray } = ops;
  if (fnArray.length > 500000 || content.items.length > 12000) throw invalid();
  const paints = new Set([
    OPS.paintImageXObject,
    OPS.paintInlineImageXObject,
    OPS.paintImageMaskXObject,
    OPS.paintImageXObjectRepeat,
    OPS.paintImageMaskXObjectRepeat,
    OPS.paintInlineImageXObjectGroup,
    OPS.paintImageMaskXObjectGroup,
  ]);
  const frames: Structure["frames"] = [];
  // Text extraction can return invisible OCR text and clipping paths. getTextContent
  // cannot reliably map those back to individual draw operators. Fail closed for type.
  const ambiguousText = fnArray.some((op, i) => op === OPS.setTextRenderingMode && ops.argsArray[i][0] >= 3);
  let textCount = 0;
  for (const item of content.items) {
    if (!("str" in item) || !item.str.trim()) continue;
    textCount++;
    const style = content.styles[item.fontName];
    if (!style || style.vertical || !p.commonObjs.has(item.fontName)) continue;
    const [a, b, c, d, x, y] = pdf.Util.transform(viewport.transform, item.transform);
    // Rotated/skewed runs and split/mixed titles are not reliable typography evidence.
    if (!(a > 0 && d < 0) || Math.abs(b) + Math.abs(c) > 0.01 || item.width <= 0) continue;
    const ascent = Number.isFinite(style.ascent) ? style.ascent : 0.8;
    const size = Math.hypot(c, d);
    const run = frame.safeParse({
      box: [x, y - size * ascent, item.width * p.userUnit, size].map(round),
      sizePt: round(size),
      font: safeFont(p.commonObjs.get(item.fontName)?.name),
    });
    if (run.success) frames.push(run.data);
  }
  const pathBoxes = pathGeometry(ops, viewport.transform, pdf);
  const vectorCount = fnArray.filter((op) => op === OPS.constructPath).length;
  return {
    source: "pdf",
    page: p.pageNumber,
    pages,
    widthPt: viewport.width,
    heightPt: viewport.height,
    textCount,
    vectorCount,
    pathBoxes,
    incompletePathBoxes: pathBoxes.length !== vectorCount,
    ...(ambiguousText ? { ambiguousText: true } : {}),
    imageCount: fnArray.filter((op) => paints.has(op)).length,
    frames,
  } satisfies Structure;
}
async function decodePages(bytes: Buffer, hint: string, details: boolean) {
  if (!bytes.length || bytes.length > maxFile || !bytes.subarray(0, 1024).includes("%PDF-")) throw invalid();
  // An AI file can contain a PDF-compatible representation. It is never treated as Illustrator DOM data.
  const pdf = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const root = fileURLToPath(new URL("./", import.meta.resolve("pdfjs-dist/package.json")));
  const loader = pdf.getDocument({
    data: new Uint8Array(bytes),
    disableFontFace: true,
    useSystemFonts: false,
    useWorkerFetch: false,
    fontExtraProperties: details,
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
    const boards: { board: Board; structure?: Structure }[] = [];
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
      if (
        details &&
        /savedwithoutpdfcontent|createpdfcompatiblefile|withoutpdfcompatibility|pdf내용없이저장/i.test(
          text.replace(/\s+/g, "")
        )
      )
        throw invalid();
      const board = record(canvas, { width, height, unit: "pdf-pt" }, hint, page, details ? "" : text);
      if (details) board.observed.readablePdfText = !!text.trim();
      boards.push({
        board,
        structure: details ? await outputStructure(p, content, doc.numPages, pdf) : undefined,
      });
      p.cleanup();
    }
    return boards;
  } finally {
    await loader.destroy();
  }
}
