import { mkdirSync, readdirSync, statSync, existsSync, writeFileSync } from "node:fs";
import { join, extname } from "node:path";
import { isolated } from "./child.js";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { BriefSchema, dimensions, type Brief } from "../brief.js";
import { hash, readLocal, safeDir, verify } from "../checkpoint.js";
import { initialPlan, reviseName, validated } from "../design.js";
import { propose } from "../project.js";
import { previewFile, renderLocal } from "../render.js";
import { observe, improved, type Evaluation, lettering } from "../quality.js";
import { desktopArchive } from "../kit.js";
import { asBrief, fieldValues, projectId, version } from "./agent.js";
import { DeskError } from "./network.js";
import { Lineage, readLineage } from "./lineage.js";

export const mode = z.enum(["mock", "illustrator"]);
type Mode = z.infer<typeof mode>;
const nativeId = z.string().regex(/^illustrator-\d{14}-[A-Za-z0-9]{6}$/);
export const reply = z.union([
  z.object({ ok: z.literal(true), id: z.union([projectId, nativeId]) }),
  z.object({ ok: z.literal(false), error: z.string().max(200) }),
]);
const read = (path: string) => JSON.parse(readLocal(path, 1024 * 1024).toString("utf8")) as unknown;
const source = (bytes: Buffer) => "data:image/png;base64," + bytes.toString("base64");
const bad = () => new DeskError("이 시안의 저장 기록이 맞지 않아 열지 않았어요. 다른 작업을 선택해 주세요.");
function labels(b: Brief) {
  return { form: fieldValues(b), scale: dimensions(b).enlargement };
}

export function quick(raw: unknown) {
  const b = asBrief(raw);
  const draft = initialPlan(b);
  const first = renderLocal(draft, [1200]);
  const firstImage = first.images.get(1200)!;
  const plan = lettering(b, observe(firstImage, 1200, b, first.inspection));
  const after = renderLocal(reviseName(draft, b, plan.fraction, plan.tracking).plan, [1200]);
  const revised = after.images.get(1200)!;
  observe(revised, 1200, b, after.inspection);
  return {
    ...labels(b),
    v001: { image: source(firstImage), tracking: -18 },
    v002: { image: source(revised), tracking: plan.tracking },
  };
}

function loadVerified(dir: string, id: string) {
  if (existsSync(join(dir, "incomplete.json"))) throw bad();
  let parent: string | null = null,
    prev: Evaluation | undefined;
  const b = BriefSchema.parse(read(join(dir, "brief.json")));
  const draft = initialPlan(b);
  function one(v: "v001" | "v002") {
    const path = safeDir(join(dir, v));
    const frozen = verify(path);
    if (frozen.mode !== "mock" || frozen.parentSha256 !== parent || frozen.version !== v) throw bad();
    if (!isDeepStrictEqual(b, BriefSchema.parse(read(join(path, "brief.json"))))) throw bad();
    const edit = prev ? propose(prev, b) : undefined;
    const plan = edit ? reviseName(draft, b, edit.fraction, edit.tracking).plan : draft;
    if (!isDeepStrictEqual(plan, validated(read(join(path, "plan.json"))))) throw bad();
    const evaluation = read(join(path, "evaluation.json")) as Evaluation;
    const images = renderLocal(plan).images;
    for (const [width, bytes] of images)
      if (hash(readLocal(join(path, previewFile(width)))) !== hash(bytes)) throw bad();
    const { tracking, contrast, thumbnailNamePx } = evaluation.geometry;
    prev = evaluation;
    parent = frozen.sha256;
    return {
      images,
      evaluation,
      checkpoint: frozen.sha256,
      view: {
        image: source(images.get(1200)!),
        tiny: source(images.get(160)!),
        tracking,
        contrast,
        thumbnailNamePx,
        issues: evaluation.issues,
      },
    };
  }
  const first = one("v001"),
    second = one("v002");
  const selected = improved(first.evaluation, second.evaluation) ? "v002" : "v001";
  const checkpoint = second.checkpoint;
  const lineage = readLineage(dir, id, checkpoint);
  return {
    dir,
    b,
    checkpoint,
    v001: first.images,
    v002: second.images,
    view: { id, ...labels(b), selected, v001: first.view, v002: second.view, lineage },
  };
}

export function exportNew(path: string, ext: "png" | "zip", bytes: Buffer) {
  if (extname(path).toLowerCase() !== "." + ext) throw new DeskError("파일 이름 끝에 ." + ext + "를 붙여 주세요.");
  try {
    writeFileSync(path, bytes, { flag: "wx", mode: 0o600, flush: true });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "EEXIST")
      throw new DeskError("같은 이름의 파일이 있어 저장하지 않았어요. 다른 이름을 입력해 주세요.");
    throw new DeskError("파일을 저장하지 못했어요. 폴더와 여유 공간을 확인해 주세요.");
  }
}

export class Workspace {
  readonly lineage = new Lineage();
  private active?: ReturnType<typeof loadVerified>;
  readonly root: string;
  busy = false;
  constructor(
    root: string,
    private readonly base: string
  ) {
    mkdirSync(root, { recursive: true, mode: 0o700 });
    this.root = safeDir(root);
  }
  private path(id: string) {
    projectId.parse(id);
    return safeDir(id === "sample" ? join(this.base, "examples/dental") : join(this.root, id));
  }
  private current(id: string) {
    if (!this.active || this.active.view.id !== projectId.parse(id)) throw bad();
    return this.active;
  }
  history() {
    const result = [];
    for (const entry of readdirSync(this.root, { withFileTypes: true })) {
      const id = entry.name;
      if (!entry.isDirectory() || !projectId.safeParse(id).success || id === "sample") continue;
      try {
        const dir = this.path(id);
        if (existsSync(join(dir, "incomplete.json"))) continue;
        const date = statSync(join(dir, "comparison.json")).mtimeMs;
        const b = BriefSchema.parse(read(join(dir, "brief.json")));
        const lineage = readLineage(dir, id);
        result.push({
          id,
          date,
          name: b.businessName,
          width: b.productionWidthMm,
          height: b.productionHeightMm,
          used: lineage?.used ?? [],
        });
      } catch {
        /* Never open partial entries automatically. */
      }
    }
    return result.sort((a, b) => b.date - a.date);
  }
  load(id: string) {
    if (this.busy) throw bad();
    try {
      const doc = loadVerified(this.path(id), id);
      this.lineage.reset();
      this.active = doc;
      return doc.view;
    } catch {
      throw bad();
    }
  }
  compare(id: string) {
    const doc = this.current(id);
    const parent = doc.view.lineage?.parent;
    if (!parent || parent.id === "sample") throw bad();
    try {
      const prior = loadVerified(this.path(parent.id), parent.id);
      if (prior.checkpoint !== parent.checkpoint) throw bad();
      return { id: parent.id, before: prior.view.v002.image, after: doc.view.v002.image, form: prior.view.form };
    } catch {
      throw bad();
    }
  }
  picture(id: string, v: "v001" | "v002") {
    const doc = this.current(id);
    return { png: doc[version.parse(v)].get(1200)!, form: doc.view.form };
  }
  save(id: string, v: "v001" | "v002", kind: "png" | "zip") {
    const doc = this.current(id);
    if (kind === "png") return doc[version.parse(v)].get(2400)!;
    return desktopArchive(doc.dir, doc.b);
  }
  folder(id: string) {
    if (id === "sample") throw bad();
    this.current(id);
    return this.path(id);
  }
  async generate(input: unknown) {
    const b = asBrief(input);
    const parent =
      this.active && this.active.view.id !== "sample"
        ? { id: this.active.view.id, checkpoint: this.active.checkpoint }
        : null;
    const id = projectId.parse(await this.render(b, "mock"));
    const dir = this.path(id);
    const checkpoint = verify(join(dir, "v002")).sha256;
    this.lineage.write(dir, { id, checkpoint }, parent, fieldValues(b));
    return this.load(id);
  }
  async illustrate(id: string) {
    const b = this.current(id).b;
    const name = await this.render(b, "illustrator");
    const dir = safeDir(join(this.root, nativeId.parse(name)));
    const first = verify(join(dir, "v001")),
      second = verify(join(dir, "v002"));
    if (first.mode !== "illustrator" || second.mode !== first.mode || second.parentSha256 !== first.sha256)
      throw bad();
    return dir;
  }
  private async render(brief: Brief, kind: Mode) {
    if (this.busy) throw new DeskError("이전 시안을 만드는 중이에요. 잠시만 기다려 주세요.");
    this.busy = true;
    try {
      const result = reply.parse(
        await isolated(this.base, "worker", { root: this.root, kind, brief }, kind === "mock" ? 60000 : 420000)
      );
      if (!result.ok) throw new DeskError(result.error);
      return result.id;
    } finally {
      this.busy = false;
    }
  }
}
