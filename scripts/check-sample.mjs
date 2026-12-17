import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { strict as assert } from "node:assert";
import { unzipSync } from "fflate";
import { hash, verify } from "../dist/src/checkpoint.js";
import { parseKorean, example } from "../dist/src/brief.js";
import { initialPlan, reviseName, layout } from "../dist/src/design.js";
import { compileScript, nativeJob } from "../dist/src/native.js";
import { comparePixels, evaluate, improved } from "../dist/src/quality.js";
import { renderLocal, previewFile } from "../dist/src/render.js";
import { reviewHtml } from "../dist/src/report.js";
import { verifyRepository } from "./check-repo.mjs";
import { fixtureArchive } from "../dist/src/kit.js";
import { propose } from "../dist/src/project.js";

const { documents, localLinks } = verifyRepository();
const root = "examples/dental";
const b = parseKorean(example);
const before = initialPlan(b);
const evidence = JSON.parse(readFileSync(join(root, "comparison.json"), "utf8"));
const jobs = [],
  versions = [],
  checks = [];
let plan = before;
for (const version of ["v001", "v002"]) {
  const dir = join(root, version);
  checks.push(verify(dir));
  jobs.push(nativeJob(b, plan, version));
  const { images, inspection } = renderLocal(plan);
  for (const [width, png] of images) {
    assert.equal(hash(png), hash(readFileSync(join(dir, previewFile(width)))));
  }
  const evaluation = evaluate(b, plan, inspection, images);
  versions.push({ images, evaluation, inspection });
  const edit = propose(evaluation);
  if (version === "v001") plan = reviseName(before, b, edit.fraction, edit.tracking).plan;
}
assert.deepEqual(evidence.versions, checks);
assert.equal(checks[0].parentSha256, null);
assert.equal(checks[1].parentSha256, checks[0].sha256);
assert.equal(evidence.source, "local-fontkit");
assert.equal(evidence.nativeVerified, false);
assert.equal(evidence.productionApproved, false);
const [a, c] = versions;
const delta = comparePixels(a.images.get(1200), c.images.get(1200), a.inspection, layout(b).slot);
assert.deepEqual(evidence.delta, delta);
assert.equal(delta.outsideNameSlot, 0);
assert.equal(evidence.selected, improved(a.evaluation, c.evaluation) ? "v002" : "v001");
assert.equal(compileScript(jobs, { portable: true }), readFileSync(join(root, "run-signage.jsx"), "utf8"));
assert.equal(reviewHtml(b, versions, evidence.selected), readFileSync(join(root, "review.html"), "utf8"));

// Always build from the checked-in sample. An explicit path also checks a historical kit.
if (process.argv.length > 3) throw Error("verify:sample [기존 시험 ZIP 경로]");
const generated = fixtureArchive(root);
const archive = process.argv[2] ? readFileSync(process.argv[2]) : generated.zip;
const files = unzipSync(archive);
const prefix = "signage-trial/";
const manifest = Buffer.from(files[prefix + "SHA256SUMS.txt"])
  .toString()
  .trim()
  .split("\n");
const expected = new Set([
  "review.html",
  "run-signage.jsx",
  "LICENSE-Illustrator-MCP.txt",
  "START-KO.txt",
  "fonts/Pretendard-ExtraBold.otf",
  "fonts/OFL.txt",
]);
for (const v of ["v001", "v002"])
  for (const file of readdirSync(join(root, v))) if (file !== ".DS_Store") expected.add(v + "/" + file);
assert.equal(Object.keys(files).length, expected.size + 1);
for (const entry of manifest) {
  const [sha, name] = entry.split("  ");
  assert(expected.delete(name));
  const data = Buffer.from(files[prefix + name]);
  assert.equal(hash(data), sha);
  if (name === "START-KO.txt")
    assert.equal(data.toString("utf8").replace(/^\uFEFF/, ""), readFileSync("docs/ILLUSTRATOR_GUIDE.txt", "utf8"));
  else {
    const path =
      name === "LICENSE-Illustrator-MCP.txt"
        ? "vendor/Illustrator-MCP/LICENSE"
        : name.startsWith("fonts/")
          ? join("assets", name)
          : join(root, name);
    assert.equal(hash(data), hash(readFileSync(path)));
  }
}
assert.equal(expected.size, 0);
assert.equal(generated.files, manifest.length + 1);
console.log(
  JSON.stringify(
    {
      versions: checks,
      delta,
      verifiedProofs: 8,
      verifiedKitFiles: manifest.length,
      kitSha256: hash(archive),
      kit: process.argv[2] ? "provided" : "rebuilt",
      documents,
      localLinks,
    },
    null,
    2
  )
);
