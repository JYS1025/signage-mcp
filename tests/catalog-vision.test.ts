import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { Catalog } from "../src/catalog/catalog.js";
import { decode } from "../src/catalog/decode.js";
import { featurePrint, featureDistance, hasVision, enrich, mergeOCR } from "../src/catalog/ocr.js";
import { sameExport } from "../src/catalog/features.js";
import { study } from "../src/catalog/lab.js";
import { queryImage } from "../src/catalog/agent.js";
import { example, parseKorean } from "../src/brief.js";
import { fieldValues } from "../src/desktop/agent.js";
import { initialPlan } from "../src/design.js";
import { renderLocal } from "../src/render.js";
import { hash } from "../src/checkpoint.js";

const b = parseKorean(example),
  form = fieldValues(b);
const pixel = readFileSync("examples/dental/v002/preview-1200.png");
function catalog(t: TestContext) {
  const parent = mkdtempSync(join(tmpdir(), "desk-vision-"));
  const db = new Catalog(parent);
  t.after(() => {
    db.close();
    rmSync(parent, { recursive: true, force: true });
  });
  return db;
}
test("압축률·해상도가 다른 재저장본은 검색에 유지하고 스킬의 근거에서는 한 번만 센다", async (t) => {
  const c = catalog(t);
  const image = await loadImage(pixel);
  const main = (await decode(pixel, "png", "a"))[0]!;
  c.add("local", "a.png", "png", hash(pixel), [main]);
  for (const width of [1200, 600, 400]) {
    const sheet = createCanvas(width, Math.round(width * 0.225));
    sheet.getContext("2d").drawImage(image, 0, 0, sheet.width, sheet.height);
    for (const q of [90, 75, 50]) {
      const jpeg = sheet.toBuffer("image/jpeg", q);
      const copy = (await decode(jpeg, "jpeg", "b"))[0]!;
      assert(sameExport(main.observed, copy.observed));
      c.add("local", width + "-" + q + ".jpeg", "jpeg", hash(jpeg), [copy]);
    }
  }
  const other = renderLocal(initialPlan({ ...b, businessName: "푸른정원치과" }), [1200]).images.get(1200)!;
  assert(!sameExport(main.observed, (await decode(other, "png", "c"))[0]!.observed));
  for (const item of c.entries())
    c.revise(item.id, { ...main.estimated, category: "dental_clinic", verified: true, allowLearning: true });
  assert.equal(c.page({}).total, 10);
  const result = study(c.entries(), { source: "local", category: "dental_clinic" });
  assert.equal(result.count, 1);
  assert.equal(result.counts.duplicate, 9);
  assert(!result.canPublish);
});
test("문자인식은 충돌하는 분류를 보류하고 연락처와 상호 원문을 버린다", async () => {
  const one = (await decode(pixel, "png", "치과"))[0]!;
  const out = mergeOCR(one, [
    { text: "서울바른학원", confidence: 0.85, bounds: [0.21, 0.3, 0.59, 0.5] },
    { text: "02-0000-0000", confidence: 0.97, bounds: [0.5, 0.6, 0.35, 0.18] },
  ]);
  assert.equal(out.estimated.category, "unknown");
  assert(out.basis.includes("conflicting"));
  const stillConflicting = mergeOCR(out, [{ text: "바른학원", confidence: 0.92, bounds: [0, 0, 1, 1] }]);
  assert.equal(stillConflicting.estimated.category, "unknown");
  assert.equal(out.estimated.nameLength, 6);
  assert(!JSON.stringify(out.estimated).includes("서울바른"));
  assert.equal(mergeOCR(one, [{ text: "치과", confidence: 0.01, bounds: [0, 0, 1, 1] }]), one);
});
test("특징 벡터 비교는 결측·손상·다른 버전을 감지하고 수치가 달라도 같은 방향을 일치시킨다", () => {
  const vector = (values: number[], revision = 2) => ({
    revision,
    bytes: Buffer.from(new Float32Array(values).buffer),
  });
  const a = vector([1, 0]);
  assert.equal(featureDistance(a, vector([10, 0])), 0);
  assert.equal(featureDistance(a, vector([0, 10])), 1);
  for (const invalid of [vector([NaN, 0]), vector([0, 0]), vector([1]), vector([1, 0], 1)])
    assert.equal(featureDistance(a, invalid), null);
});
test(
  "Mac Vision에서 한글을 분석하고 로컬 특징 벡터로 정렬한다. 원문·벡터를 화면에 넘기지 않는다",
  { skip: !hasVision() },
  async (t) => {
    const c = catalog(t);
    const item = await enrich((await decode(pixel, "png", "0001.png"))[0]!);
    assert(item.basis.includes("vision"));
    assert(item.embedding);
    assert([1, 2].includes(item.embedding.revision));
    assert(item.embedding.bytes.length >= 768 * 4);
    c.add("local", "0001.png", "png", hash(pixel), [item]);
    const query = queryImage(form);
    const v = await featurePrint(item.preview);
    assert(v);
    const d = featureDistance(v, item.embedding);
    assert(d !== null && d < 0.01);
    const response = c.page({}, { ...query, embedding: v });
    assert(response.items[0]!.match!.featureDistance !== null);
    assert(!JSON.stringify(response).includes(v.bytes.toString("base64").slice(0, 90)));
    assert(!JSON.stringify(response).includes(b.businessName));
    c.db.exec("UPDATE embeddings SET checksum='bad'");
    assert.equal(c.page({}, { ...query, embedding: v }).items[0]!.match!.featureDistance, null);
    assert.equal(await featurePrint(Buffer.from("not png")), undefined);
  }
);
