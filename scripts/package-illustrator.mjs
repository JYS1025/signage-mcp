import { generated } from "./workspace.mjs";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import assert from "node:assert/strict";
import { zipSync, unzipSync } from "fflate";
import { selectionMenu, lesson } from "../dist/src/illustrator/portable.js";
import { hash, readLocal } from "../dist/src/checkpoint.js";
const read = (s) => readFileSync(s);
const utf = (s) => Buffer.from("\uFEFF" + s.replace(/\r?\n/g, "\r\n"), "utf8");
const prefix = "Signage-Illustrator/";
const files = {
  "00-시작하기.txt": utf(read("docs/SELECTION_KO.txt").toString("utf8")),
  "01-연습간판.jsx": utf(lesson()),
  "02-선택수정.jsx": utf(selectionMenu()),
  "fonts/OFL.txt": read("assets/fonts/OFL.txt"),
  "fonts/Pretendard-ExtraBold.otf": read("assets/fonts/Pretendard-ExtraBold.otf"),
  "LICENSE-Illustrator-MCP.txt": read("vendor/Illustrator-MCP/LICENSE"),
};
files["SHA256SUMS.txt"] = Buffer.from(
  Object.entries(files)
    .map(([name, data]) => hash(data) + "  " + name + "\n")
    .join("")
);
const archive = Buffer.from(
  zipSync(Object.fromEntries(Object.entries(files).map(([name, data]) => [prefix + name, data])), {
    level: 8,
    mtime: new Date(2025, 0, 1),
  })
);
const file = "Signage-Illustrator-0.3.0.zip";
const check = process.argv[2] === "--check";
if (check ? process.argv.length > 4 : process.argv.length !== 2)
  throw Error("illustrator:pack 또는 verify:illustrator [ZIP 경로]");
const output = check ? null : generated("releases", "illustrator");
const dir = output?.dir;
const zip = check ? (process.argv[3] ? resolve(process.argv[3]) : undefined) : join(dir, file);
if (!check) {
  writeFileSync(zip, archive, { flag: "wx" });
  for (const [name, data] of Object.entries(files)) {
    const path = join(dir, prefix, name);
    mkdirSync(join(path, ".."), { recursive: true });
    writeFileSync(path, data, { flag: "wx" });
  }
}
// The checked-in manifest pins the release without vendoring a ZIP or duplicate fonts.
if (check) {
  const evidence = JSON.parse(read("docs/evidence/desktop/portable.json"));
  assert.equal(evidence.zip, file);
  assert.equal(evidence.sha256, hash(archive));
  assert.deepEqual(evidence.files, Object.keys(files));
}
const captured = zip ? readLocal(zip) : archive;
assert.equal(hash(captured), hash(archive));
const content = unzipSync(captured);
assert.deepEqual(
  Object.keys(content),
  Object.keys(files).map((name) => prefix + name)
);
for (const [name, bytes] of Object.entries(files)) {
  const entry = prefix + name;
  if (dir) assert.equal(hash(readLocal(join(dir, entry))), hash(bytes));
  assert.equal(hash(Buffer.from(content[entry])), hash(bytes));
  if (name.endsWith(".jsx")) {
    const src = bytes.toString("utf8");
    assert.equal(src[0], "\uFEFF");
    assert.doesNotMatch(src, /\.close\(SaveOptions|executeMenuCommand|\.execute\(|eval\(|new Socket|app\.quit/);
  }
}
output?.finish();
console.log(
  JSON.stringify(
    {
      zip: check ? file : zip,
      mode: !check ? "built" : zip ? "provided" : "rebuilt",
      bytes: archive.length,
      sha256: hash(archive),
      files: Object.keys(files),
      illustratorTested: false,
    },
    null,
    2
  )
);
