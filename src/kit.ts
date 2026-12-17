import { join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { zipSync, unzipSync } from "fflate";
import { BriefSchema, dimensions, example, parseKorean, type Brief } from "./brief.js";
import { fresh, hash, put, readLocal, safeDir, verify } from "./checkpoint.js";
import { initialPlan, reviseName, validated } from "./design.js";
import { compileScript, nativeJob } from "./native.js";
import { propose } from "./project.js";
import { evaluate, improved, type Evaluation } from "./quality.js";
import { InspectionSchema, previewFile, widths } from "./render.js";
import { reviewHtml } from "./report.js";

// Rebuild executable and HTML from validated data. Never copy unrelated files or a directory tree.
function buildArchive(input: string, baseline: Brief, guide: Buffer, mtime?: Date) {
  const source = safeDir(input);
  const entries: Record<string, Uint8Array> = {};
  const draft = initialPlan(baseline);
  let prior: Evaluation | undefined,
    parentSha: string | null = null;
  const versions = (["v001", "v002"] as const).map((version) => {
    const dir = safeDir(join(source, version));
    const record = verify(dir);
    if (record.mode !== "mock" || record.version !== version || record.parentSha256 !== parentSha)
      throw Error("모의 시안 세트에만 사용할 수 있습니다.");
    const read = (name: string) => readLocal(join(dir, name));
    const json = (name: string) => JSON.parse(read(name).toString("utf8"));
    const brief = BriefSchema.parse(json("brief.json"));
    const plan = validated(json("plan.json"));
    const edit = prior ? propose(prior, baseline) : undefined;
    const expected = edit ? reviseName(draft, baseline, edit.fraction, edit.tracking).plan : draft;
    if (
      !isDeepStrictEqual(
        { ...brief, workingScale: dimensions(brief).workingScale },
        { ...baseline, workingScale: dimensions(baseline).workingScale }
      ) ||
      !isDeepStrictEqual(plan, expected)
    )
      throw Error("내장 시험 자료만 묶을 수 있습니다.");
    const inspection = InspectionSchema.parse(json("inspection.json"));
    const images = new Map(widths.map((w) => [w, read(previewFile(w))]));
    const evaluation = evaluate(brief, plan, inspection, images);
    const manifest = json("checkpoint.json");
    for (const [name, digest] of Object.entries(manifest.files)) {
      const data = read(name);
      if (hash(data) !== digest) throw Error("묶음 생성 중 내용 변경");
      entries[version + "/" + name] = data;
    }
    const bytes = read("checkpoint.json");
    if (hash(bytes) !== record.sha256) throw Error("묶음 생성 중 버전 변경");
    entries[version + "/checkpoint.json"] = bytes;
    parentSha = record.sha256;
    prior = evaluation;
    return { job: nativeJob(brief, plan, version), evaluation, images };
  });
  const selection = improved(versions[0]!.evaluation, versions[1]!.evaluation) ? "v002" : "v001";
  const generated = {
    "review.html": reviewHtml(baseline, versions, selection),
    "run-signage.jsx": compileScript(
      versions.map((v) => v.job),
      { portable: true }
    ),
  };
  for (const [name, data] of Object.entries(generated)) {
    if (readLocal(join(source, name)).toString("utf8") !== data)
      throw Error("현재 코드로 시안을 다시 생성하세요. " + name);
    entries[name] = Buffer.from(data);
  }
  entries["START-KO.txt"] = Buffer.concat([Buffer.from("\ufeff"), guide]);
  entries["fonts/Pretendard-ExtraBold.otf"] = readLocal(resolve("assets/fonts/Pretendard-ExtraBold.otf"));
  entries["fonts/OFL.txt"] = readLocal(resolve("assets/fonts/OFL.txt"));
  entries["LICENSE-Illustrator-MCP.txt"] = readLocal(resolve("vendor/Illustrator-MCP/LICENSE"));
  const sums =
    Object.keys(entries)
      .sort()
      .map((path) => hash(Buffer.from(entries[path]!)) + "  " + path)
      .join("\n") + "\n";
  entries["SHA256SUMS.txt"] = Buffer.from(sums);
  const paths = Object.entries(entries).map(([key, value]) => ["signage-trial/" + key, value] as const);
  const zip = Buffer.from(zipSync(Object.fromEntries(paths), { level: 6, mtime }));
  const archived = unzipSync(zip);
  if (
    Object.keys(archived).length !== Object.keys(entries).length ||
    Object.entries(entries).some(
      ([file, bytes]) => !Buffer.from(archived["signage-trial/" + file]!).equals(Buffer.from(bytes))
    )
  )
    throw Error("압축 검증 실패");
  return { zip, files: Object.keys(entries).length };
}

export function desktopArchive(input: string, brief: Brief) {
  const b = BriefSchema.parse(brief);
  const d = dimensions(b);
  const guide = Buffer.from(
    [
      "간판공방 · " + b.businessName + " · Illustrator 시험용 묶음",
      "실물 " + d.productionWidthMm + " × " + d.productionHeightMm + " mm, 작업 축척 1/" + d.enlargement + ".",
      "이 파일에는 시안의 문구와 연락처가 포함될 수 있습니다. 작업자만 열 수 있는 로컬 폴더에 압축을 풀어 주세요.",
      "review.html에서 두 시안을 확인하세요. PNG는 로컬에서 만든 RGB 검토용입니다.",
      "Illustrator 2020 이상과 Pretendard ExtraBold 글꼴이 필요합니다. fonts 폴더를 확인하세요.",
      "업무 문서가 열려 있으면 실행하지 마세요. 빈 Illustrator에서 파일 > 스크립트 > 기타 스크립트로 run-signage.jsx를 선택하세요.",
      "새 illustrator-proof 폴더에 초안과 수정안의 editable.ai, 검토용 outline-review.ai 및 확인 기록을 만듭니다.",
      "검사에 실패하면 사용을 중단하세요. 편집본과 제작용 후보를 구분하고 문구, 치수, 색상, 출력 조건을 별도 확인하세요.",
      "이 기능은 Illustrator 실기 검증 전입니다. 자동으로 제작 승인하지 않습니다.",
    ].join("\n") + "\n"
  );
  return buildArchive(input, b, guide).zip;
}

// The CLI trial kit is deliberately restricted to the built-in synthetic sample.
export function fixtureArchive(input: string) {
  return buildArchive(
    input,
    parseKorean(example),
    readLocal(resolve("docs/ILLUSTRATOR_GUIDE.txt")),
    new Date(2025, 0, 1)
  );
}

export function packageFixture(input: string, parent?: string) {
  const { zip, files } = fixtureArchive(input);
  const dir = fresh("trial-kit", parent);
  put(dir, "signage-trial.zip", zip);
  return {
    zip: join(dir, "signage-trial.zip"),
    files,
    sha256: hash(zip),
    bytes: zip.length,
    productionApproved: false,
    includesNativeArtwork: false,
  };
}
