import { z } from "zod";
import { Catalog } from "../catalog/catalog.js";
import { importFolder, seedDemo } from "../catalog/import.js";
import { DeskError } from "./network.js";

async function processIntake() {
  let raw = "";
  for await (const bytes of process.stdin) {
    raw += bytes;
    if (raw.length > 16384) throw Error();
  }
  const input = z.object({ library: z.string(), folder: z.string().optional() }).strict().parse(JSON.parse(raw));
  const shelf = new Catalog(input.library);
  try {
    return { ok: true, report: input.folder ? await importFolder(shelf, input.folder) : await seedDemo(shelf) };
  } finally {
    shelf.close();
  }
}
processIntake()
  .catch((e) => ({
    ok: false,
    error:
      e instanceof DeskError ? e.message : "폴더의 자료를 처리하지 못했어요. 형식과 저장 공간을 확인해 주세요.",
  }))
  .then((v) => process.stdout.write(JSON.stringify(v)));
