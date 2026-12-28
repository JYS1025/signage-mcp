import { lstatSync } from "node:fs";
import { basename, join } from "node:path";
import { hash, readLocal, safeDir } from "../checkpoint.js";
import { folderName, type Study, type Metric } from "../catalog/lab.js";
import { labels } from "../catalog/features.js";
import { Journal, profile, reviewId, stale, type Profile } from "./journal.js";
import { concepts, describeTrait, thresholds, type VisualStudy } from "./visual-study.js";
import { modelId } from "./vision.js";

export function visualGuide(s: Study, rules: VisualStudy["rules"]) {
  return [
    s.label + "    |    직접 고른 시각 항목",
    "",
    ...rules.flatMap((r) => [
      describeTrait(r),
      concepts[r.key].tips[r.target],
      `분석 ${r.train}/${r.total}건    별도 확인 ${r.check}/${r.held}건    미확인 ${r.unknown.length}건`,
      "",
    ]),
    "항목을 철회하려면 채팅에서 학습 기록 목록을 요청하세요. 이 파일과 검토 원본은 남습니다.",
    "",
  ].join("\n");
}
const reviewFolder = (area: string) => reviewId.parse(basename(area).normalize("NFC"));

// Only fixed labels and the local review identifier belong in the line the user may copy.
export function comparisonInstructions(area: string, { scope }: Study) {
  const subject = labels.category[scope.category] + " " + labels.kind[scope.kind ?? "unknown"];
  return [
    "첫 시안과 비교할 때",
    "이번에도 쓸 특징을 골라 같은 업종과 종류로 시안을 먼저 요청하세요.",
    "그림이 나오면 아래 한 줄만 복사해 같은 채팅에 보내세요. 파일은 첨부하지 마세요.",
    "",
    `방금 만든 ${subject} 시안을 ${reviewFolder(area)}에 저장한 규칙과 비교해 줘. 적용하지 마.`,
    "",
  ].join("\n");
}
function checksum(area: string, name: string) {
  const full = join(area, name);
  if (lstatSync(full).nlink !== 1) throw stale();
  return hash(readLocal(full, 128 * 1024 ** 2));
}
function fingerprints(
  root: string,
  folder: string,
  category: Profile["category"],
  id?: string,
  structure?: string
) {
  const area = safeDir(join(safeDir(root), reviewId.parse(folder)));
  if (structure && checksum(area, "구조.json") !== structure) throw stale();
  let shelf: Profile["shelf"] = null;
  if (id) {
    const dir = safeDir(join(safeDir(join(area, "DesignSkills")), folderName({ source: "local", category }, id)));
    shelf = { id, markdown: checksum(dir, "SKILL.md"), record: checksum(dir, "rules.json") };
  }
  return {
    document: checksum(area, "visual.json"),
    ...(structure ? { structure } : {}),
    database: checksum(area, "library.sqlite"),
    manual: checksum(area, "내-디자인-스킬.txt"),
    shelf,
  };
}
export function saveGuide(
  root: string,
  area: string,
  s: Study,
  chosen: VisualStudy["rules"],
  metrics: Metric[],
  id: string | undefined,
  write: (data: Buffer) => void,
  structure?: string
) {
  const measurements = s.passed
    .filter((r) => metrics.includes(r.key))
    .map(({ key, target, band, display }) => ({ key, target, band, display }));
  if (
    !s.ratio ||
    s.scope.source !== "local" ||
    chosen.some((r) => !r.pass) ||
    (!chosen.length && !metrics.length) ||
    measurements.length !== metrics.length ||
    !!id !== !!metrics.length
  )
    throw stale();
  const journal = new Journal(root),
    prior = journal.read(),
    folder = reviewFolder(area);
  const data = Buffer.from(
    JSON.stringify(
      { model: modelId, thresholds, study: s.id, scope: s.scope, rules: chosen, metrics, applied: false },
      null,
      2
    ) + "\n"
  );
  write(data);
  const sealed = fingerprints(root, folder, s.scope.category, id, structure);
  if (sealed.document !== hash(data)) throw stale();
  const guide = profile.parse({
    type: "guide",
    category: s.scope.category,
    kind: s.scope.kind,
    folder,
    ...sealed,
    rules: chosen.map(({ key, target }) => ({ key, target })),
    metrics: measurements,
    min: s.ratio.min,
    max: s.ratio.max,
  });
  journal.append(prior.head, () => guide);
}
export function verifyGuide(root: string, guide: Profile) {
  const { document, database, manual, shelf } = fingerprints(
    root,
    guide.folder,
    guide.category,
    guide.shelf?.id,
    guide.structure
  );
  if (
    document !== guide.document ||
    database !== guide.database ||
    manual !== guide.manual ||
    shelf?.markdown !== guide.shelf?.markdown ||
    shelf?.record !== guide.shelf?.record
  )
    throw stale();
}
