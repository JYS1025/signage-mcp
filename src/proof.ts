import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { BriefSchema } from "./brief.js";
import { readLocal, safeDir, verify } from "./checkpoint.js";
import { layout, validated } from "./design.js";
import { nativeFiles, nativeJob, validateReceipt, verifyEnvelope, type Previous } from "./native.js";
import { assertSameObjects, comparePixels, evaluate, improved, inspectContent } from "./quality.js";

// Read-only cross-check for an off-machine run of run-signage.jsx. Neither runs JSX nor writes
// a checkpoint. A receipt is useful evidence but cannot authenticate an untrusted sender.
export function checkProof(reference: string, illustratorFolder: string) {
  const local = safeDir(reference),
    base = safeDir(illustratorFolder);
  const result = verifyEnvelope(readLocal(join(base, "receipt.json"), 4 * 1024 * 1024).toString("utf8"));
  if (
    !/^Adobe Illustrator\b/i.test(result.application) ||
    !(parseFloat(result.version) >= 24) ||
    result.versions.length !== 2
  )
    throw Error("지원되는 Illustrator 실행 기록이 아닙니다.");
  let previous: Previous | undefined,
    parent: string | null = null;
  const checked = result.versions.map((row, i) => {
    const version = i === 0 ? "v001" : "v002";
    const path = join(local, version);
    const ref = verify(path);
    if (ref.mode !== "mock" || ref.version !== version || ref.parentSha256 !== parent)
      throw Error("모의 시안 버전 연결이 올바르지 않습니다.");
    parent = ref.sha256;
    const read = (name: string) => JSON.parse(readLocal(join(path, name)).toString("utf8")) as unknown;
    const brief = BriefSchema.parse(read("brief.json"));
    const plan = validated(read("plan.json"));
    const job = nativeJob(brief, plan, version);
    validateReceipt(row, job, previous);
    previous = { job, ids: row.ids };
    const pre = inspectContent(brief, plan, row.before);
    if (pre.length) throw Error("저장 전 검사 불일치 " + pre.join(" / "));
    const { images, hashes } = nativeFiles(base, row);
    const evaluation = evaluate(brief, plan, row.inspection, images);
    return { brief, doc: row.inspection, images, evaluation, hashes };
  });
  const a = checked[0]!,
    b = checked[1]!;
  if (!isDeepStrictEqual(a.brief, b.brief)) throw Error("두 버전의 의뢰서가 다릅니다.");
  assertSameObjects(a.doc.items, b.doc.items);
  const delta = comparePixels(a.images.get(1200)!, b.images.get(1200)!, a.doc, layout(a.brief).slot);
  if (!delta.changed || delta.outsideNameSlot) throw Error("수정 범위 불일치");
  return {
    application: result.application,
    version: result.version,
    source: "offline-receipt",
    productionApproved: false,
    selected: improved(a.evaluation, b.evaluation) ? "v002" : "v001",
    delta,
    versions: checked.map(({ hashes, evaluation }) => ({
      hashes,
      geometry: evaluation.geometry,
      issues: evaluation.issues,
    })),
    note: "로컬 파일과 실행 기록을 대조했습니다. 이 명령은 Illustrator를 직접 실행하거나 제작을 승인하지 않습니다.",
  };
}
