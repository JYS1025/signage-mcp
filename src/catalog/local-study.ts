import { randomInt } from "node:crypto";
import { lstatSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { hash, readLocal, safeDir } from "../checkpoint.js";
import { DeskError } from "../errors.js";
import { Catalog } from "./catalog.js";
import { exampleMeasurements } from "./chat.js";
import { sector, kind, labels } from "./features.js";
import {
  evidenceFor,
  imageMetric,
  metric,
  minimum,
  SkillShelf,
  studyWithCases,
  type Focus,
  type Study,
} from "./lab.js";
import { layoutEvidence } from "./layout-evidence.js";
import {
  changed,
  drawingSet,
  groupLabel,
  inputStamp,
  limit,
  reviewSet,
  sheet,
  type DrawingReader,
  type ReviewFormat,
} from "./review-sheet.js";
import { axis, type Vision } from "../learning/vision.js";
import { concepts, studyPictures, visualReport, type VisualStudy } from "../learning/visual-study.js";
import { comparisonInstructions, saveGuide, visualGuide } from "../learning/guide.js";

const pin = z.number().int().min(100000).max(999999);
const cards = z.array(z.number().int().min(1).max(limit)).min(1).max(limit);
const keys = z.array(metric).min(1).max(metric.options.length);
export const localInput = z
  .object({
    action: z.enum(["prepare", "study", "save", "cancel"]),
    category: sector.optional(),
    kind: kind.optional(),
    code: pin
      .optional()
      .describe("사용자가 검토표 또는 후보 파일에서 직접 읽어 알려준 해당 단계의 여섯 자리 번호"),
    approved: cards.optional().describe("컴퓨터에서 검토 후 사용자가 명시적으로 허용한 그림 번호만"),
    keys: z
      .array(imageMetric)
      .min(1)
      .max(imageMetric.options.length)
      .optional()
      .describe("사용자가 후보에서 직접 골라 저장하라고 한 항목만"),
  })
  .strict();
const visual = z.array(axis).min(1).max(axis.options.length);
const format = z.enum(["png", "ai", "pdf", "illustrator"]);
export const learningInput = localInput.extend({
  format: format
    .optional()
    .describe(
      "prepare에서만 지정. 기본 png. ai는 PDF 호환 AI 사본, pdf는 PDF 사본만. illustrator는 사용자가 직접 열어 둔 AI 사본의 객체 검토를 명시적으로 요청한 경우만."
    ),
  keys: keys
    .optional()
    .describe("저장할 측정 항목만. 상호 글꼴 font, 글자 크기 비율 typeRatio, Illustrator 자간 tracking 포함"),
  visual: visual.optional().describe("시각 후보 중 사용자가 직접 고른 항목만"),
});
const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("prepare"), category: sector, kind, format: format.optional() }).strict(),
  z.object({ action: z.literal("study"), code: pin, approved: cards }).strict(),
  z.object({ action: z.literal("save"), code: pin, keys: keys.optional(), visual: visual.optional() }).strict(),
  z.object({ action: z.literal("cancel") }).strict(),
]);

type Snapshot = {
  format: ReviewFormat;
  area: string;
  folder: string;
  scope: Focus;
  stamp: string;
  files: Map<string, string>;
  code: number;
  attempts: number;
};
type Work = Snapshot &
  (
    | { stage: "review"; cards: ReturnType<typeof reviewSet>["cards"] }
    | { stage: "candidate"; study: Study; pictures?: VisualStudy }
  );
const nextCode = () => randomInt(100000, 1000000);
const writeNew = (dir: string, name: string, bytes: Buffer | string, files: Map<string, string>) => {
  const data = typeof bytes === "string" ? "\ufeff" + bytes.replace(/\r?\n/g, "\r\n") : bytes;
  writeFileSync(join(dir, name), data, { flag: "wx", mode: 0o600 });
  files.set(name, hash(data));
};
function checkFiles(w: Work) {
  const area = safeDir(w.area);
  if (area !== w.area || inputStamp(w.folder, w.format) !== w.stamp) throw changed();
  const names = readdirSync(area).filter((n) => ![".DS_Store", "Thumbs.db", "desktop.ini"].includes(n));
  if (names.length !== w.files.size) throw changed();
  for (const file of names) {
    const path = join(area, file);
    if (
      !w.files.has(file.normalize("NFC")) ||
      lstatSync(path).nlink !== 1 ||
      w.files.get(file.normalize("NFC")) !== hash(readLocal(path, 128 * 1024 ** 2))
    )
      throw changed();
  }
}
function candidateReport(
  cases: ReturnType<typeof studyWithCases>,
  code: number,
  ids: Map<string, number>,
  pictures?: VisualStudy
) {
  const s = cases.result;
  const refs = (hashes: string[]) => hashes.map((x) => ids.get(x) + "번").join(", ") || "없음";
  const section = (label: string) => refs(s.evidence.filter((e) => e.split === label).map((e) => e.digest));
  const exceptions = (r: Study["rules"][number]) => {
    const { different, unknown } = evidenceFor([...cases.train, ...cases.hold], r);
    return "값이 다른 그림    " + refs(different) + "    미확인    " + refs(unknown);
  };
  const lines = [
    s.label + "    |    내 디자인 규칙 후보",
    "",
    "확인한 작업 " + s.count + "건    규칙을 찾은 그림 " + section("분석"),
    "따로 확인한 그림 " + section("검증"),
    "같은 주문의 수정본이 여러 장이면 한 장만 골라 다시 검토하세요.",
    "우연히 같을 수도 있습니다. 다음 주문에도 일부러 쓰고 싶은 특징만 고르세요.",
    "",
  ];
  const layout = layoutEvidence(cases);
  if (layout) {
    lines.push("검토표에서 함께 볼 그림", "");
    if (layout.groups) {
      for (const [i, group] of layout.groups.entries())
        lines.push(
          `배치 ${i + 1}    대표 ${refs([group.representative])}    분석 ${group.train}건    별도 확인 ${group.check}건`
        );
      const summary = (r: Study["rules"][number]) =>
        `${r.display} (분석 ${r.train}/${r.trainTotal}, 별도 확인 ${r.check}/${r.checkTotal})`;
      for (const { first, second, shared } of layout.comparisons)
        lines.push(
          `· ${first.title}    ${shared ? "공통" : "차이"}`,
          "  배치 1    " + summary(first),
          "  배치 2    " + summary(second)
        );
      if (!layout.comparisons.length) lines.push("두 배치에서 모두 반복된 색이나 로고 항목이 없습니다.");
      lines.push("상호 위치와 크기로 나눠 본 결과입니다. 배치별 비교는 참고만 하고 따로 저장하지 않습니다.");
    } else {
      lines.push(
        "분석한 그림 중 상호 위치와 크기가 다른 그림들과 가장 비슷한 예는 " +
          refs([layout.representative]) +
          "입니다.",
        layout.reason
      );
    }
    lines.push("");
  }
  if (pictures) lines.push(...visualReport(pictures, refs));
  const idea = pictures?.rules.find((r) => r.pass);
  lines.push("측정한 항목", "");
  if (!s.canPublish && !idea)
    lines.push("반복된 규칙을 찾지 못해 저장을 보류했어요. 다른 작업을 모아 다시 검토하세요.");
  for (const r of s.passed)
    lines.push(
      "· " + r.title + "    " + r.display,
      `  분석 ${r.train}/${r.trainTotal}건 일치    별도 확인 ${r.check}/${r.checkTotal}건 일치`,
      "  " + exceptions(r),
      ""
    );
  if (s.canPublish || idea)
    lines.push(
      "저장번호 " + code,
      "원하는 항목의 이름만 골라 같은 채팅으로 보내세요.",
      "예시    저장번호 " +
        code +
        ". " +
        (s.passed[0]?.title ?? concepts[idea!.key].label) +
        " 항목만 내 디자인 스킬로 저장해 줘.",
      ""
    );
  if (s.rules.some((r) => !r.pass)) lines.push("저장할 수 없는 항목", "");
  for (const r of s.rules.filter((r) => !r.pass))
    lines.push(
      "· " + r.title + "    " + r.reason + "    " + exceptions(r),
      `  분석 ${r.train}/${r.trainTotal}건 일치    별도 확인 ${r.check}/${r.checkTotal}건 일치`,
      ""
    );
  lines.push(
    "",
    "너비와 높이는 간판 전체에 대한 비율입니다. 예를 들어 65% ± 9%p라면 56~74%를 같은 경향으로 셉니다.",
    "색과 여백은 미리보기에서 측정한 근사값입니다. 출력 조건을 확정하지 않습니다.",
    ...(s.rules.some((r) => r.key === "typeRatio")
      ? [
          "글자 크기는 상호 문자 크기(pt)와 작업판 높이(pt)의 비율입니다. 윤곽선의 원래 서식은 추정하지 않습니다.",
          cases.train.some((s) => s.item.observed.unit === "ai-pt")
            ? "문자 서식은 Illustrator의 현재 값입니다. 대체된 글꼴은 직접 확인하세요."
            : "글꼴과 크기는 PDF 출력 기록을 기준으로 합니다. 원래 서식, 자간과 편집 여부는 확인할 수 없습니다.",
        ]
      : []),
    "이 묶음에서만 관찰한 경향입니다. 다른 작업에 자동으로 적용하지 않습니다."
  );
  return lines.join("\n") + "\n";
}

function simpleGuide(s: Study, selected: Study["rules"]) {
  return [
    s.label + "    |    내가 고른 디자인 스킬",
    "",
    `확인한 작업 ${s.count}건에서 아래 ${selected.length}가지를 골랐습니다.`,
    "비슷한 가로 간판을 만들 때 참고하세요. 작업마다 문구와 실제 치수를 먼저 확인하세요.",
    "",
    ...selected.flatMap((r, i) => [
      `${i + 1}. ${r.title}    ${r.display}`,
      `   분석 ${r.train}/${r.trainTotal}건, 별도 확인 ${r.check}/${r.checkTotal}건 일치    예외 또는 미확인 ${r.exceptions.length}건`,
      "",
    ]),
    "너비와 높이는 전체 간판에서 상호가 차지하는 비율입니다.",
    "± 값은 같은 경향을 세기 위한 범위입니다. 실제 제작 오차를 뜻하지 않습니다.",
    "색은 그림에서 본 값입니다. 인쇄할 색과 글꼴은 작업 전에 따로 확인하세요.",
    "",
    "그림과 예외는 이 폴더의 검토표와 후보.txt에서 확인하세요.",
    "시안이나 코덱스 설정은 바뀌지 않았습니다. 새 대화에 자동으로 적용되지 않습니다.",
    "",
  ].join("\n");
}

// One review at a time, tied to this stdio session. Neither approval code is returned to the model.
// The only directory supplied to the constructor belongs to the portable installation, never the request.
export class LocalSkillSession {
  private work?: Work;
  private busy = false;
  constructor(
    private readonly root: string,
    private readonly model?: Vision,
    private readonly native?: DrawingReader
  ) {}
  async invoke(input: unknown) {
    const parsed = command.safeParse(input);
    if (!parsed.success)
      throw new DeskError(
        "업종과 종류, 검토번호와 허용한 그림 번호, 저장번호와 항목을 단계별로 따로 알려 주세요."
      );
    const cmd = parsed.data;
    if (this.busy) throw new DeskError("처리 중입니다. 앞선 요청이 끝날 때까지 기다려 주세요.");
    this.busy = true;
    try {
      if (cmd.action === "cancel") {
        this.work = undefined;
        return {
          stage: "cancelled",
          message: "진행 중인 자료 검토를 취소했어요. 이미 만든 로컬 파일은 그대로 둡니다.",
        };
      }
      if (cmd.action === "prepare") {
        if (cmd.format && !this.model) throw new DeskError("도면 검토는 새 학습판의 Chat에서 요청해 주세요.");
        if (this.model && cmd.kind === "unknown")
          throw new DeskError("시각 항목을 비교하려면 간판 종류를 먼저 확인해 주세요.");
        if (this.work)
          throw new DeskError("이미 검토 중입니다. 새 검토표를 만들려면 기존 자료 검토를 먼저 취소하세요.");
        return await this.prepare(
          { source: "local", category: cmd.category, kind: cmd.kind },
          cmd.format ?? "png"
        );
      }
      const w = this.work;
      if (!w || (cmd.action === "study") !== (w.stage === "review"))
        throw new DeskError(
          "이 대화에 해당 단계의 검토가 없어요. 같은 채팅인지 확인하고, 연결이 끝났다면 새 검토표부터 시작하세요."
        );
      if (cmd.code !== w.code) {
        if (++w.attempts >= 3) {
          this.work = undefined;
          throw new DeskError("번호가 세 번 달라 검토를 중단했어요. 새 검토표부터 시작하세요.");
        }
        throw new DeskError("번호가 맞지 않아요. 추측하지 말고 사용자가 직접 확인한 여섯 자리 번호를 요청하세요.");
      }
      safeDir(this.root);
      checkFiles(w);
      if (cmd.action === "study" && w.stage === "review") {
        const ids = new Set(cmd.approved);
        if (ids.size !== cmd.approved.length || !cmd.approved.every((n) => w.cards.some((c) => c.n === n)))
          throw new DeskError("검토표에 있는 번호를 중복 없이 골라 주세요.");
        if (new Set(w.cards.filter((c) => ids.has(c.n)).map((c) => c.sha)).size !== ids.size)
          throw new DeskError("같은 파일의 여러 면은 한 작업입니다. 파일당 한 번호만 골라 주세요.");
        if (ids.size < minimum)
          throw new DeskError("서로 다른 작업 5건 이상을 확인한 뒤 분석할 수 있어요. 억지로 추가하지 마세요.");
        this.work = undefined;
        return await this.study(w, ids);
      }
      if (cmd.action === "save" && w.stage === "candidate") {
        const metrics = cmd.keys ?? [],
          picked = cmd.visual ?? [];
        const selected = w.pictures?.rules.filter((r) => r.pass && picked.includes(r.key)) ?? [];
        if (
          (!metrics.length && !picked.length) ||
          picked.length !== selected.length ||
          new Set(metrics).size !== metrics.length ||
          !metrics.every((k) => w.study.passed.some((rule) => rule.key === k))
        )
          throw new DeskError("저장 가능한 후보 중 직접 고른 항목 이름만 알려 주세요.");
        this.work = undefined;
        const pages: string[] = [];
        let id: string | undefined;
        if (metrics.length) {
          const db = new Catalog(w.area);
          try {
            const shelf = new SkillShelf(db, true);
            const result = shelf.publish({ scope: w.scope, study: w.study.id, keys: metrics });
            const ok = shelf.load(result.id);
            id = result.id;
            pages.push(simpleGuide(ok.study, ok.rules));
          } finally {
            db.close();
          }
        }
        if (selected.length) pages.push(visualGuide(w.study, selected));
        if (this.model) pages.push(comparisonInstructions(w.area, w.study));
        writeNew(w.area, "내-디자인-스킬.txt", pages.join("\n"), w.files);
        if (this.model)
          saveGuide(
            this.root,
            w.area,
            w.study,
            selected,
            metrics,
            id,
            (data) => writeNew(w.area, "visual.json", data, w.files),
            w.files.get("구조.json")
          );
        return {
          stage: "saved",
          applied: false,
          installed: false,
          productionApproved: false,
          message: this.model
            ? "같은 검토 폴더의 내-디자인-스킬.txt에 고른 항목을 저장했어요. 첫 시안을 만든 뒤 이 파일의 마지막 한 줄만 복사해 보내면 비교할 수 있어요. 자동으로 적용하지 않습니다."
            : "같은 검토 폴더의 내-디자인-스킬.txt에서 읽어 보세요. DesignSkills 아래의 SKILL.md와 rules.json을 저장하고 대조했어요. 자동 적용이나 전역 설치는 하지 않았습니다.",
        };
      }
      throw changed();
    } catch (e) {
      if (e instanceof DeskError) throw e;
      throw new DeskError(
        "로컬 파일을 확인하지 못했어요. 기존 자료와 검토 폴더를 확인하세요. 자동으로 다시 실행하지 마세요."
      );
    } finally {
      this.busy = false;
    }
  }
  private async prepare(scope: Focus, format: ReviewFormat) {
    const examples = await exampleMeasurements();
    const root = safeDir(this.root);
    const folder = join(root, labels.category[scope.category]);
    const set =
      format === "png"
        ? reviewSet(folder, scope, examples)
        : await drawingSet(folder, scope, examples, format, this.native);
    if (!set)
      return { stage: "cancelled", message: "Illustrator에서 취소했어요. 검토표와 스킬을 만들지 않았습니다." };
    const id = "검토-" + randomInt(1000, 10000) + "-" + randomInt(1000, 10000);
    const location = join(root, id);
    mkdirSync(location, { mode: 0o700 });
    const area = safeDir(location);
    const files = new Map<string, string>();
    const code = nextCode();
    const pages = Math.ceil(set.cards.length / 4);
    const eligible = new Set(set.cards.map((c) => c.sha)).size >= minimum;
    const help = eligible
      ? "검토번호 " + code + "\n상호 영역과 설명이 맞고 스킬 근거로 써도 되는 그림 번호만 골라 주세요."
      : "서로 다른 작업이 5건 이상 필요합니다. 조건에 맞는 자료를 더 모아 새 검토를 시작하세요.";
    writeNew(
      area,
      "목록.txt",
      [
        groupLabel(scope),
        "",
        help,
        "",
        ...(format === "png"
          ? ["그림 번호와 원본 PNG 사본"]
          : [
              "파일당 한 면만 고르세요. 같은 주문의 수정본은 하나만 선택하세요.",
              format === "illustrator"
                ? "각 파일의 현재 아트보드만 확인했습니다. 숨긴 항목과 마스크 안쪽은 제외합니다. 글꼴 대체를 확인하세요."
                : "PDF 출력면입니다. 레이어, 자간, 원래 글꼴과 편집 가능성은 확인할 수 없습니다.",
              "규격은 작업 문서의 pt입니다. 상호 영역·색상은 그림에서 추정합니다. 글자 정보가 다르면 그 번호를 빼세요.",
              "상세 정보는 구조.json에 있습니다. 이 폴더를 채팅에 올리지 마세요.",
            ]),
        "",
        ...set.log,
        "",
      ].join("\n"),
      files
    );
    if (format !== "png")
      writeNew(
        area,
        "구조.json",
        Buffer.from(
          JSON.stringify(
            {
              version: 1,
              format,
              origin: "top-left",
              unit: "pt",
              box: "x,y,width,height",
              productionScale: null,
              cards: set.cards.map((c) => ({
                number: c.n,
                digest: c.sha,
                observed: c.structure,
                estimated: {
                  titleNormalized: c.board.estimated.title,
                  matchedStyle: c.board.observed.titleStyle ?? null,
                },
              })),
            },
            null,
            2
          ) + "\n"
        ),
        files
      );
    for (let i = 0; i < pages; i++) {
      const chunk = set.cards.slice(4 * i, 4 * i + 4);
      const name = "검토표-" + String(i + 1).padStart(2, "0") + ".png";
      writeNew(area, name, sheet(chunk, scope, eligible ? code : 0, i + 1, pages), files);
    }
    if (eligible)
      this.work = {
        stage: "review",
        format,
        scope,
        folder,
        area,
        stamp: set.stamp,
        files,
        code,
        attempts: 0,
        cards: set.cards,
      };
    return {
      stage: eligible ? "review" : "insufficient",
      folder: id,
      message: eligible
        ? "References 안의 해당 검토 폴더에서 목록.txt와 검토표 PNG를 직접 열어 보세요. 업종, 초록 테두리와 설명이 맞는 서로 다른 작업 5건 이상을 파일당 한 면씩 골라 같은 대화에 검토번호와 허용할 그림 번호를 알려 주세요. 그림은 첨부하지 마세요."
        : set.cards.length
          ? "검토표와 목록.txt에서 읽은 내용을 확인하세요. 서로 다른 작업이 5건 미만이라 규칙 저장은 보류했어요."
          : "쓸 수 있는 그림이 없어요. 해당 폴더의 목록.txt에서 제외 이유를 확인하세요.",
    };
  }
  private async study(w: Extract<Work, { stage: "review" }>, ids: Set<number>) {
    // All views must point to the chosen page, even when the same file has later pages.
    const approved = new Map(w.cards.filter((c) => ids.has(c.n)).map((c) => [c.sha, c]));
    const db = new Catalog(w.area);
    let cases: ReturnType<typeof studyWithCases>;
    try {
      for (const c of approved.values()) {
        db.transaction(() => db.add("local", String(c.n) + "." + c.format, c.format, c.sha, [c.board]));
        db.revise("local-" + c.sha + "-" + c.board.page, {
          ...c.board.estimated,
          verified: true,
          allowLearning: true,
        });
      }
      cases = studyWithCases(db.entries(), w.scope);
    } finally {
      db.close();
    }
    const s = cases.result;
    const files = w.files;
    files.set("library.sqlite", hash(readLocal(join(w.area, "library.sqlite"), 128 * 1024 ** 2)));
    const pictures = this.model
      ? await studyPictures(cases, (sha) => approved.get(sha)!.board.preview, this.model)
      : undefined;
    if (this.model) checkFiles(w);
    const eligible = s.canPublish || !!pictures?.rules.some((r) => r.pass);
    let code = nextCode();
    while (code === w.code) code = nextCode();
    writeNew(
      w.area,
      "후보.txt",
      candidateReport(cases, code, new Map(Array.from(approved, ([sha, c]) => [sha, c.n])), pictures),
      files
    );
    if (eligible) {
      const { scope, area, folder, stamp, format } = w;
      this.work = {
        stage: "candidate",
        study: s,
        pictures,
        scope,
        area,
        folder,
        stamp,
        format,
        files,
        code,
        attempts: 0,
      };
    }
    return {
      stage: eligible ? "candidate" : "held",
      published: false,
      message: eligible
        ? "같은 검토 폴더의 후보.txt에서 분석과 별도 확인 결과를 보세요. 저장하려면 저장번호와 원하는 항목 이름만 직접 알려 주세요."
        : "저장을 보류했어요. 같은 검토 폴더의 후보.txt에서 근거를 확인하세요.",
    };
  }
}
