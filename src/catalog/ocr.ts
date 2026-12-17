import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { PNG } from "pngjs";
import { classify, region, type Board, type Embedding } from "./features.js";
export { featureDistance, type Embedding } from "./features.js";
const binary = fileURLToPath(new URL("../../../.work/native/signage-ocr", import.meta.url));
const line = z
  .object({
    text: z.string().max(800),
    confidence: z.number().min(0).max(1),
    bounds: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  })
  .strict();
const lines = z.array(line).max(80);
export const hasVision = () => process.platform === "darwin" && existsSync(binary);
async function vision<T>(png: Buffer, schema: z.ZodType<T>, args: string[]) {
  if (!hasVision() || png.length > 4 * 1024 * 1024) return;
  return new Promise<T | undefined>((resolve) => {
    const proc = execFile(
      binary,
      args,
      {
        timeout: 12000,
        encoding: "utf8",
        maxBuffer: 192 * 1024,
        windowsHide: true,
        env: { HOME: process.env.HOME, TMPDIR: process.env.TMPDIR, PATH: "/usr/bin:/bin" },
      },
      (err, out) => {
        if (err) {
          resolve(undefined);
          return;
        }
        try {
          resolve(schema.parse(JSON.parse(out)));
        } catch {
          resolve(undefined);
        }
      }
    );
    proc.stdin?.on("error", () => {});
    proc.stdin?.end(png);
  });
}
export async function recognize(png: Buffer) {
  return (await vision(png, lines, [])) ?? [];
}
const descriptor = z
  .object({
    revision: z.union([z.literal(1), z.literal(2)]),
    count: z.number().int().min(1).max(4096),
    data: z.string().base64().max(21848),
  })
  .strict();
export async function featurePrint(png: Buffer): Promise<Embedding | undefined> {
  const result = await vision(png, descriptor, ["--features"]);
  if (!result) return;
  const bytes = Buffer.from(result.data, "base64");
  if (bytes.length === result.count * 4) return { revision: result.revision, bytes };
}
// Keep categories, tags, character count and a provisional rectangle only. Discard recognized strings.
export function mergeOCR(board: Board, raw: unknown): Board {
  const usable = lines.parse(raw).filter((v) => v.confidence >= 0.4 && v.text.trim());
  if (!usable.length) return board;
  const groups = classify(usable.map((v) => v.text).join(" "));
  const title = usable
    .filter(
      (v) =>
        /[가-힣A-Za-z]{2}/.test(v.text) && !/\d{3}[-\s]?\d{4}/.test(v.text) && region.safeParse(v.bounds).success
    )
    .sort((a, b) => b.bounds[3] ** 2 * b.bounds[2] - a.bounds[3] ** 2 * a.bounds[2])[0];
  const e = { ...board.estimated };
  const basis = [...board.basis, "vision"];
  if (groups.category !== "unknown" && !basis.includes("conflicting")) {
    if (e.category !== "unknown" && e.category !== groups.category) {
      e.category = "unknown";
      basis.push("conflicting");
    } else e.category = groups.category;
  }
  if (title) {
    e.nameLength = Math.min(60, [...title.text.trim().replace(/\s/g, "")].length) || null;
    if (!e.title || e.title[2] > title.bounds[2] * 1.18) e.title = title.bounds;
  }
  e.tags = [...new Set([...e.tags, ...groups.tags])].slice(0, 8);
  return { ...board, estimated: e, basis };
}
export async function enrich(board: Board) {
  if (!hasVision()) return board;
  board = { ...board, embedding: await featurePrint(board.preview) };
  const box = board.estimated.title;
  if (box) {
    const src = PNG.sync.read(board.preview);
    const pad = Math.max(4, Math.round(src.height * 0.045));
    const x = Math.max(0, Math.floor(box[0] * src.width) - pad),
      y = Math.max(0, Math.floor(box[1] * src.height) - pad);
    const w = Math.min(src.width, Math.ceil((box[0] + box[2]) * src.width) + pad) - x;
    const h = Math.min(src.height, Math.ceil((box[1] + box[3]) * src.height) + pad) - y;
    const canvas = new PNG({ width: w, height: h });
    PNG.bitblt(src, canvas, x, y, w, h, 0, 0);
    const read = await recognize(PNG.sync.write(canvas));
    const normalized = read.map((v) => {
      const [left, top, width, height] = v.bounds;
      return {
        ...v,
        bounds: [
          (x + left * w) / src.width,
          (y + top * h) / src.height,
          (width * w) / src.width,
          (height * h) / src.height,
        ],
      };
    });
    const updated = mergeOCR(board, normalized);
    if (updated !== board && (updated.estimated.category !== "unknown" || updated.basis.includes("conflicting")))
      return updated;
  }
  return mergeOCR(board, await recognize(board.preview));
}
