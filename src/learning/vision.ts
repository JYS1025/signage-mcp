import { lstatSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import { z } from "zod";
import { hash, readLocal, safeDir } from "../checkpoint.js";
import { DeskError } from "../errors.js";

// Each pair uses the same subject. Only English, single-space, lower-case words are tokenized at build time.
export const prompts = {
  simplicity: [
    ["a simple minimalist store sign", "clean minimal graphic design with plain lettering"],
    ["a busy decorative store sign", "complex ornate graphic design with many decorations"],
  ],
  emphasis: [
    ["a sign dominated by large text", "large typography with a small logo"],
    ["a sign dominated by a large illustration", "a large illustration with small typography"],
  ],
  temperature: [
    ["a logo in cool blue and green colors", "a blue or green business sign"],
    ["a logo in warm red and orange colors", "a red or orange business sign"],
  ],
  variety: [
    ["a graphic design with only two colors", "a sign with a limited color palette"],
    ["a graphic design with many rainbow colors", "a multicolored sign with many bright colors"],
  ],
} as const;
export const axes = Object.keys(prompts) as (keyof typeof prompts)[];
export type Axis = keyof typeof prompts;
export const axis = z.enum(axes as [Axis, ...Axis[]]);
export const modelId = "clip-b32-6b7c523-q8-sign-v1";
export const modelFiles = {
  "vision_model_quantized.onnx": "583fd1110a514667812fee7d684952aaf82a99b959760c8d7dca7e0ab9839299",
  "ort.wasm.bundle.min.mjs": "51bd7168175767324ab0acfcfc4ca94a096a3826e3ebac9ccc4f195eb865f8dd",
  "ort-wasm-simd-threaded.wasm": "4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d",
  "phrases.json": "f64c372bef135ec17bced7b8f5c6445af94af6782ed77d7573bb455a1399e099",
  "clip-LICENSE": "987e63b32f6c89ff5160e429458a872ff048e6860b590a3912e938f9da8f14db",
  "ort-LICENSE": "2f07c72751aed99790b8a4869cf2311df85a860b22ded05fa22803587a48922c",
  "ort-ThirdPartyNotices.txt": "143764b952fdb1a7c69ce653bfba74a7744d6a8a573bfb73e235fba356c83de3",
};
export type Vision = { encode(image: Buffer): Promise<Reading> };
export type Reading = { vector: number[]; margins: Record<Axis, number> };
const side = 224,
  area = side * side;
const mean = [0.48145466, 0.4578275, 0.40821073],
  std = [0.26862954, 0.26130258, 0.27577711];
const fail = () =>
  new DeskError(
    "오프라인 이미지 모델 또는 입력을 확인하지 못했습니다. 다른 모델로 대신 판단하거나 자동 재시도하지 않습니다."
  );
export function normalize(vector: ArrayLike<number>) {
  if (vector.length !== 512) throw fail();
  const length = Math.hypot(...Array.from(vector));
  if (!Number.isFinite(length) || length < 1e-9) throw fail();
  return Array.from(vector, (v) => v / length);
}
export function similarity(a: number[], b: number[]) {
  return a.reduce((s, v, i) => s + v * b[i]!, 0);
}

// Only bounded, internally rendered or re-encoded PNGs reach this point.
// Keep both ends of the sign. Box-average the entire board and pad with its border color.
export function pixels(image: Buffer) {
  if (
    image.length < 33 ||
    image.length > 32 * 1024 ** 2 ||
    image.toString("hex", 0, 8) !== "89504e470d0a1a0a" ||
    image.readUInt32BE(16) * image.readUInt32BE(20) > 12_000_000
  )
    throw fail();
  const { width: w, height: h, data } = PNG.sync.read(image);
  if (w < 12 || h < 12) throw fail();
  const scale = side / Math.max(w, h),
    width = Math.max(1, Math.round(w * scale)),
    height = Math.max(1, Math.round(h * scale));
  const left = Math.floor((side - width) / 2),
    top = Math.floor((side - height) / 2);
  const tensor = new Float32Array(3 * area);
  const channel = (n: number, c: number) => (n / 255 - mean[c]!) / std[c]!;
  for (let c = 0; c < 3; c++) {
    const samples: number[] = [];
    for (let x = 0; x < w; x += Math.max(1, Math.floor(w / 60))) {
      samples.push(data[4 * x + c]!, data[4 * (x + (h - 1) * w) + c]!);
    }
    const bg = samples.sort((a, b) => a - b)[Math.floor(samples.length / 2)]!;
    tensor.fill(channel(bg, c), c * area, (c + 1) * area);
    for (let y = 0; y < height; y++) {
      const y0 = Math.floor((y * h) / height),
        y1 = Math.max(y0 + 1, Math.floor(((y + 1) * h) / height));
      for (let x = 0; x < width; x++) {
        const x0 = Math.floor((x * w) / width),
          x1 = Math.max(x0 + 1, Math.floor(((x + 1) * w) / width));
        let sum = 0;
        for (let row = y0; row < y1; row++)
          for (let col = x0; col < x1; col++) {
            const i = 4 * (row * w + col);
            sum += ((data[i + c]! - bg) * data[i + 3]!) / 255 + bg;
          }
        tensor[c * area + (y + top) * side + left + x] = channel(sum / ((x1 - x0) * (y1 - y0)), c);
      }
    }
  }
  return tensor;
}

type Runtime = {
  env: { wasm: { numThreads: number; wasmBinary: Buffer } };
  InferenceSession: {
    create: (
      model: Buffer,
      options: { executionProviders: string[] }
    ) => Promise<{
      run: (feeds: Record<string, unknown>) => Promise<{ image_embeds: { data: Float32Array } }>;
      release: () => Promise<void>;
    }>;
  };
  Tensor: new (type: string, values: Float32Array, dims: number[]) => unknown;
};
export function modelAsset(dir: string, name: keyof typeof modelFiles) {
  const file = join(safeDir(dir), name);
  if (lstatSync(file).nlink !== 1) throw fail();
  const bytes = readLocal(file, name.endsWith(".onnx") ? 90_000_000 : 16_000_000);
  if (hash(bytes) !== modelFiles[name]) throw fail();
  return bytes;
}

// Load the exact checked JS bytes, even if a file changes between verification and initialization.
// The WASM module, weights and text vectors are supplied as bytes. There is no URL or download fallback.
export async function openVision(directory: string) {
  try {
    const file = (name: keyof typeof modelFiles) => modelAsset(directory, name);
    const bank = JSON.parse(file("phrases.json").toString("utf8"));
    if (bank.model !== modelId || JSON.stringify(bank.prompts) !== JSON.stringify(prompts)) throw fail();
    const text: Record<string, number[]> = {};
    for (const groups of Object.values(prompts))
      for (const group of groups) for (const phrase of group) text[phrase] = normalize(bank.vectors[phrase]);
    const model = file("vision_model_quantized.onnx"),
      wasm = file("ort-wasm-simd-threaded.wasm");
    const ort: Runtime = await import(
      "data:text/javascript;base64," + file("ort.wasm.bundle.min.mjs").toString("base64")
    );
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.wasmBinary = wasm;
    const session = await ort.InferenceSession.create(model, { executionProviders: ["wasm"] });
    return {
      async encode(image: Buffer): Promise<Reading> {
        try {
          const pixel_values = new ort.Tensor("float32", pixels(image), [1, 3, side, side]);
          const vector = normalize((await session.run({ pixel_values })).image_embeds.data);
          const avg = (phrases: readonly string[]) =>
            phrases.reduce((sum, p) => sum + similarity(vector, text[p]!), 0) / phrases.length;
          const margins = Object.fromEntries(
            axes.map((k) => [k, avg(prompts[k][0]) - avg(prompts[k][1])])
          ) as Reading["margins"];
          return { vector, margins };
        } catch {
          throw fail();
        }
      },
      close: () => session.release(),
    };
  } catch {
    throw fail();
  }
}

export function offlineVision(directory: string): Vision {
  let load: ReturnType<typeof openVision> | undefined;
  return {
    async encode(image) {
      const model = await (load ??= openVision(directory));
      return model.encode(image);
    },
  };
}
