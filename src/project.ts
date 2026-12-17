import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { type Brief, dimensions, BriefSchema } from "./brief.js";
import { fresh, put, seal, verify } from "./checkpoint.js";
import { initialPlan, layout, reviseName } from "./design.js";
import { withMock, type MockSession } from "./mcp.js";
import { compileScript, detectIllustrator, liveStage, nativeJob, type Previous, type Version } from "./native.js";
import { evaluate, lettering, improved, comparePixels, assertSameObjects, type Evaluation } from "./quality.js";
import { renderLocal, previewFile } from "./render.js";
import { reviewHtml } from "./report.js";

type Mode = "mock" | "illustrator";
export function propose(assessment: Evaluation, b: Partial<Brief> = {}) {
  const normal = assessment.observations.find((o) => o.width === 1200)!;
  const { fraction, tracking, reason } = lettering(b, normal);
  return { fraction, tracking, observed: assessment.issues, reason };
}

export async function runProject(input: Brief, mode: Mode, parent?: string) {
  if (mode !== "mock" && mode !== "illustrator") throw Error("실행 모드 오류");
  const b = BriefSchema.parse(input),
    dims = dimensions(b);
  const draft = initialPlan(b);
  if (mode === "illustrator") {
    const host = await detectIllustrator();
    if (!host.automationAvailable || !host.running)
      throw Error("BLOCKED · 실행 중인 Illustrator를 찾지 못했습니다. 작업 파일은 만들지 않았습니다.");
  }
  const dir = fresh(mode, parent);
  put(dir, "brief.json", b);
  try {
    const processVersions = async (mock?: MockSession) => {
      let previous: Previous | undefined;
      const run = async (
        version: Version,
        revision?: ReturnType<typeof reviseName>,
        proposal?: ReturnType<typeof propose>
      ) => {
        const plan = revision?.plan ?? draft;
        const job = nativeJob(b, plan, version);
        const versionDir = join(dir, version);
        const parentSha256 = version === "v002" ? verify(join(dir, "v001")).sha256 : null;
        let evidence, rendered;
        if (mock) {
          evidence = await mock.stage(plan, revision?.updates);
          rendered = renderLocal(plan);
          mkdirSync(versionDir, { mode: 0o700 });
          for (const [width, bytes] of rendered.images) put(versionDir, previewFile(width), bytes);
          put(versionDir, "mock-mcp.json", evidence);
        } else {
          const native = await liveStage(dir, job, previous);
          previous = { job, ids: native.ids };
          rendered = native;
          put(versionDir, "native.json", native.receipt);
        }
        put(versionDir, "brief.json", b);
        put(versionDir, "plan.json", plan);
        put(versionDir, "dimensions.json", dims);
        put(versionDir, "compiled.json", job.plan);
        put(versionDir, "inspection.json", rendered.inspection);
        if (revision)
          put(versionDir, "revision.json", { proposal, diff: revision.diff, updates: revision.updates });
        const evaluation = evaluate(b, plan, rendered.inspection, rendered.images);
        put(versionDir, "evaluation.json", evaluation);
        const checkpoint = seal(versionDir, version, mode, parentSha256);
        return { evaluation, rendered, job, checkpoint };
      };
      const first = await run("v001");
      const proposal = propose(first.evaluation, b);
      const revision = reviseName(draft, b, proposal.fraction, proposal.tracking);
      const second = await run("v002", revision, proposal);
      if (verify(join(dir, "v001")).sha256 !== second.checkpoint.parentSha256) throw Error("원본 버전 변경 감지");
      assertSameObjects(first.rendered.inspection.items, second.rendered.inspection.items);
      const delta = comparePixels(
        first.rendered.images.get(1200)!,
        second.rendered.images.get(1200)!,
        first.rendered.inspection,
        layout(b).slot
      );
      if (!delta.changed || delta.outsideNameSlot)
        throw Error("수정 대상 밖의 픽셀이 바뀌었거나 수정이 반영되지 않았습니다.");
      const selected = improved(first.evaluation, second.evaluation) ? "v002" : "v001";
      const summary = {
        mode,
        source: first.evaluation.source,
        selected,
        productionApproved: false,
        delta,
        versions: [first.checkpoint, second.checkpoint],
        visualCritic: "local-pixel-metrics",
        modelUsed: false,
        nativeVerified: mode === "illustrator",
        referenceSource: "none",
        logomark: "test-vector",
      };
      put(dir, "run-signage.jsx", compileScript([first.job, second.job], { portable: true }));
      put(
        dir,
        "review.html",
        reviewHtml(
          b,
          [first, second].map((v) => ({ evaluation: v.evaluation, images: v.rendered.images })),
          selected
        )
      );
      put(dir, "comparison.json", summary);
      return { dir, ...summary };
    };
    if (mode === "mock") {
      const scratch = join(dir, "mock-server");
      mkdirSync(scratch, { mode: 0o700 });
      return await withMock(scratch, processVersions);
    }
    return await processVersions();
  } catch (error) {
    put(dir, "incomplete.json", { mode, productionApproved: false, reason: String(error) });
    throw Error("검증 중단 [" + dir + "] " + String(error), { cause: error });
  }
}
