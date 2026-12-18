// First-run source setup and ZIP builds share the same verified local model and fixed prompt bank.
import { execFileSync } from "node:child_process";
import {
  existsSync,
  lstatSync,
  readFileSync,
  readdirSync,
  renameSync,
  writeFileSync,
  rmdirSync,
  unlinkSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fileHash, root, scratch, workDir } from "./workspace.mjs";
import { connectedSource } from "../dist/src/learning/source.js";
import { hash } from "../dist/src/checkpoint.js";
import { prompts, modelId, modelFiles, modelAsset, normalize } from "../dist/src/learning/vision.js";

const hf = "https://huggingface.co/Xenova/clip-vit-base-patch32/resolve/6b7c523703ae26e39be4b03774966f8571c7f523/";
const ms = "https://raw.githubusercontent.com/microsoft/onnxruntime/v1.31.1/";
const archive = "https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-1.31.1.tgz";
const downloads = {
  "clip-LICENSE": [
    "https://raw.githubusercontent.com/openai/CLIP/d05afc436d78f1c48dc0dbf8e5980a9d471f35f6/LICENSE",
    modelFiles["clip-LICENSE"],
  ],
  "ort-LICENSE": [ms + "LICENSE", modelFiles["ort-LICENSE"]],
  "ort-ThirdPartyNotices.txt": [ms + "ThirdPartyNotices.txt", modelFiles["ort-ThirdPartyNotices.txt"]],
  "vision_model_quantized.onnx": [
    hf + "onnx/vision_model_quantized.onnx",
    modelFiles["vision_model_quantized.onnx"],
  ],
  "text_model_quantized.onnx": [
    hf + "onnx/text_model_quantized.onnx",
    "73baab855d406190da9faa498cfedf65f15cf309f4cc7385b7b032e6d08e5c3a",
  ],
  "tokenizer.json": [hf + "tokenizer.json", "f7f3b7af117d467b58374797691a6438d3e6b9e9cef800dfd5dced7f697a90cd"],
  "web.tgz": [archive, "bdccdb9fbb9ab537247c0c734e9b1d2b1b338b4f2a09faa58f0dc1cfa27c312c"],
};
const options = { flag: "wx", mode: 0o600 };
function assets(dir) {
  const cache = process.env.SIGNAGE_VISION_ARCHIVES;
  const source = cache ? resolve(cache) : scratch("clip-download");
  const files = {};
  for (const [name, [url, digest]] of Object.entries(downloads)) {
    const path = join(source, name);
    if (!cache)
      execFileSync(
        "curl",
        [
          "-q",
          "--proto",
          "=https",
          "--proto-redir",
          "=https",
          "-fsSL",
          "--max-time",
          "360",
          "--max-filesize",
          "100000000",
          "--retry",
          "1",
          "-o",
          path,
          url,
        ],
        { stdio: "inherit" }
      );
    if (!lstatSync(path).isFile() || fileHash(path) !== digest) throw Error(name + " 파일의 해시를 확인하세요.");
    files[name] = path;
    if (Object.hasOwn(modelFiles, name)) writeFileSync(join(dir, name), readFileSync(path), options);
  }
  for (const name of ["ort.wasm.bundle.min.mjs", "ort-wasm-simd-threaded.wasm"]) {
    const part = execFileSync("tar", ["-xzOf", files["web.tgz"], "package/dist/" + name], {
      maxBuffer: 24 * 1024 ** 2,
    });
    if (hash(part) !== modelFiles[name]) throw Error("런타임 구성 파일이 다릅니다.");
    writeFileSync(join(dir, name), part, options);
  }
  return files;
}

// Restricted CLIP BPE for the fixed ASCII phrases. Never tokenize requests or customer material.
export function tokenizer({ model: { vocab, merges } }) {
  const order = new Map(merges.map((s, i) => [s, i]));
  function word(text) {
    let pieces = Array.from(text);
    pieces[pieces.length - 1] += "</w>";
    while (pieces.length > 1) {
      let best = Infinity,
        pair;
      for (let i = 0; i + 1 < pieces.length; i++) {
        const key = pieces[i] + " " + pieces[i + 1],
          rank = order.get(key);
        if (rank < best) {
          best = rank;
          pair = key;
        }
      }
      if (!pair) break;
      const next = [];
      for (let i = 0; i < pieces.length; i++) {
        if (pieces[i] + " " + pieces[i + 1] === pair) next.push(pieces[i] + pieces[++i]);
        else next.push(pieces[i]);
      }
      pieces = next;
    }
    return pieces.map((p) => vocab[p]);
  }
  return (phrase) => {
    if (!/^[a-z]+( [a-z]+)*$/.test(phrase)) throw Error("고정 영문 표현만 허용합니다.");
    const ids = [vocab["<|startoftext|>"], ...phrase.split(" ").flatMap(word), vocab["<|endoftext|>"]];
    if (ids.length > 77 || !ids.every(Number.isInteger)) throw Error("토큰을 확인하세요.");
    return ids;
  };
}
async function bank(dir, files) {
  const ort = await import(
    "data:text/javascript;base64," + modelAsset(dir, "ort.wasm.bundle.min.mjs").toString("base64")
  );
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmBinary = modelAsset(dir, "ort-wasm-simd-threaded.wasm");
  const token = tokenizer(JSON.parse(readFileSync(files["tokenizer.json"], "utf8")));
  // Cross-checked against Hugging Face tokenizers 0.21.4 using the pinned tokenizer.json.
  const tokens = Object.fromEntries(
    Object.values(prompts)
      .flat(2)
      .map((p) => [p, token(p)])
  );
  if (hash(JSON.stringify(tokens)) !== "9a32960a0a60bde784b8300cb21ea4972ad009859b3413225dcf03e8c6037631")
    throw Error("고정 문장의 토큰을 다시 대조해 주세요.");
  const session = await ort.InferenceSession.create(readFileSync(files["text_model_quantized.onnx"]), {
    executionProviders: ["wasm"],
  });
  const vectors = {};
  try {
    for (const phrase of Object.values(prompts).flat(2)) {
      const ids = tokens[phrase];
      const input_ids = new ort.Tensor("int64", BigInt64Array.from(ids, BigInt), [1, ids.length]);
      const { text_embeds } = await session.run({ input_ids });
      vectors[phrase] = normalize(text_embeds.data).map((x) => Math.round(x * 100000));
    }
  } finally {
    await session.release();
  }
  const bytes = JSON.stringify({ model: modelId, prompts, vectors });
  console.log("표현", Object.keys(vectors).length, "개", hash(bytes));
  writeFileSync(join(dir, "phrases.json"), bytes, options);
}

export function checkModel(dir) {
  if (readdirSync(dir).length !== Object.keys(modelFiles).length) throw Error("모델 폴더의 구성을 확인하세요.");
  for (const name of Object.keys(modelFiles)) modelAsset(dir, name);
  return dir;
}
export function modelDir() {
  return join(workDir(), "vision-v1");
}
export async function prepareVision() {
  const dest = modelDir();
  if (existsSync(dest)) return checkModel(dest);
  const dir = scratch("offline-vision", workDir());
  const files = assets(dir);
  await bank(dir, files);
  checkModel(dir);
  renameSync(dir, dest);
  return dest;
}
export function assertDevelopmentCache(checkout) {
  try {
    connectedSource(checkout);
  } catch {
    return;
  }
  throw Error("GitHub로 설치한 Chat에서 이 모델을 사용합니다. 모델을 그대로 두었습니다.");
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length === 2) console.log("로컬 모델 검증 완료", await prepareVision());
  else if (process.argv.length === 3 && process.argv[2] === "--clean") {
    const dir = modelDir();
    if (existsSync(dir)) {
      assertDevelopmentCache(root);
      checkModel(dir);
      for (const name of Object.keys(modelFiles)) unlinkSync(join(dir, name));
      rmdirSync(dir);
    }
    console.log("검증된 개발용 모델 캐시 정리 완료");
  } else throw Error("vision:setup 또는 vision:clean을 사용하세요.");
}
