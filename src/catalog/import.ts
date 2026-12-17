import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { z } from "zod";
import { seedSamples } from "./samples.js";
import { hash, readLocal, safeDir } from "../checkpoint.js";
import { stageFolder } from "../staging.js";
import { Catalog } from "./catalog.js";
import { decode, maxFile } from "./decode.js";
import { digest, type } from "./features.js";
import { DeskError } from "../errors.js";
import { enrich, featurePrint } from "./ocr.js";

const manifest = z.object({
  files: z.array(
    z.object({
      relativePath: z.string(),
      copy: z.string().regex(/^\d{6}\.(pdf|ai|png|jpg|jpeg)$/),
      sha256: digest,
      bytes: z.number().positive(),
    })
  ),
});
export async function importFolder(catalog: Catalog, folder: string) {
  const source = safeDir(folder);
  if (source === catalog.root || catalog.root.startsWith(source + "/") || source.startsWith(catalog.root + "/"))
    throw new DeskError("원본 폴더와 자료실 폴더는 분리해 주세요.");
  const scratch = mkdtempSync(join(catalog.root, "import-"));
  const batch = randomUUID();
  const issues: Array<{ file: string; reason: "illustrator" | "decode" | "size" }> = [];
  let added = 0,
    duplicates = 0,
    pages = 0;
  try {
    let staged;
    try {
      staged = await stageFolder(source, scratch, { files: 250, bytes: 2 * 1024 ** 3 });
    } catch {
      throw new DeskError(
        "폴더를 복사하지 못했어요. 읽기 권한과 빈 파일을 확인하고 한 번에 250개, 합계 2GB 이하로 나눠 주세요."
      );
    }
    const rows = manifest.parse(JSON.parse(readLocal(join(staged.dir, "manifest.json")).toString("utf8")));
    if (!rows.files.length) throw new DeskError("PNG, JPG, PDF 또는 AI 파일이 있는 폴더를 선택해 주세요.");
    for (const f of rows.files) {
      const format = type.parse(extname(f.copy).slice(1));
      if (catalog.hasFile("local", f.sha256)) {
        duplicates++;
        continue;
      }
      if (f.bytes > maxFile) {
        issues.push({ file: f.relativePath, reason: "size" });
        continue;
      }
      const bytes = readLocal(join(staged.dir, f.copy), maxFile);
      if (hash(bytes) !== f.sha256) throw new DeskError("복사본이 달라져 처리를 중단했습니다.");
      let boards;
      try {
        boards = await decode(bytes, format, join(basename(source), f.relativePath));
      } catch {
        issues.push({ file: f.relativePath, reason: format === "ai" ? "illustrator" : "decode" });
        continue;
      }
      for (let i = 0; i < boards.length; i++) boards[i] = await enrich(boards[i]!);
      catalog.transaction(() => catalog.add("local", f.relativePath, format, f.sha256, boards));
      added++;
      pages += boards.length;
    }
    const report = {
      added,
      pages,
      duplicates,
      skippedLinks: staged.skippedLinks,
      issues,
      externalTransfer: false,
    };
    catalog.logBatch(batch, source, report);
    return report;
  } finally {
    // Only our newly generated scratch tree is removed. The source is never written to.
    rmSync(scratch, { recursive: true, force: true });
  }
}

export function seedDemo(catalog: Catalog) {
  return seedSamples(catalog, async (data, name) => {
    const [board] = await decode(data, "png", name);
    board!.embedding = await featurePrint(board!.preview);
    return board!;
  });
}
