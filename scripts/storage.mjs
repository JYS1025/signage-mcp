// Works before pnpm install. The default mode is read-only.
import { lstatSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { groups, root, unchanged } from "./workspace.mjs";

const args = process.argv.slice(2);
if (args.some((arg) => !["--apply", "--json"].includes(arg))) throw Error("사용법: storage [--apply] [--json]");
const apply = args.includes("--apply");

const totals = {};
const candidates = [];
const seen = new Set();
const size = (path) => {
  const meta = lstatSync(path);
  if (meta.isDirectory()) return readdirSync(path).reduce((n, f) => n + size(join(path, f)), 0);
  if (meta.nlink > 1) {
    const id = meta.dev + ":" + meta.ino;
    if (seen.has(id)) return 0;
    seen.add(id);
  }
  return meta.blocks === undefined ? meta.size : meta.blocks * 512;
};
const add = (name, path) => {
  totals[name] = (totals[name] ?? 0) + size(path);
};
for (const name of readdirSync(root)) {
  const path = join(root, name);
  if (name !== ".work" || !lstatSync(path).isDirectory()) {
    add(
      ["node_modules", "deliverables", "output", "dist", ".git", "vendor"].includes(name) ? name : "프로젝트 파일",
      path
    );
    continue;
  }
  for (const sub of readdirSync(path)) {
    const dir = join(path, sub);
    const key = ".work/" + sub;
    add(key, dir);
    if (!groups.includes(sub) || !lstatSync(dir).isDirectory()) continue;
    for (const id of readdirSync(dir)) {
      const item = join(dir, id);
      const bytes = size(item);
      if (!unchanged(item)) continue;
      if (apply) rmSync(item, { recursive: true });
      candidates.push({ path: key + "/" + id, bytes });
    }
  }
}
const bytes = Object.values(totals).reduce((n, v) => n + v, 0);
const cleanable = candidates.reduce((n, f) => n + f.bytes, 0);
const mb = (n) => (n / 1024 ** 2).toFixed(1).padStart(9) + " MiB";
if (args.includes("--json")) {
  console.log(JSON.stringify({ apply, bytes, cleanable, totals, candidates }, null, 2));
} else {
  console.log(mb(bytes), apply ? "정리 전 전체" : "프로젝트 전체");
  for (const [k, v] of Object.entries(totals).sort((a, b) => b[1] - a[1])) console.log(mb(v), k);
  for (const file of candidates) console.log(mb(file.bytes), apply ? "삭제" : "정리 가능", file.path);
  console.log(mb(cleanable), apply ? "정리 완료" : "검증된 임시 산출물 · 삭제하려면 corepack pnpm run clean");
}
