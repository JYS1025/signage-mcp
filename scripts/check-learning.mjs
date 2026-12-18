// Real CPU inference, synthetic Korean design input, no account and no Illustrator.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { bundleKey, scratch } from "./workspace.mjs";
import { prepareReferences } from "./chat-workspace.mjs";
import { skillFixtures } from "./skill-fixtures.mjs";
import { learningCycle } from "./learning-cycle.mjs";
import { compareLearning } from "./compare-learning.mjs";
import { checkModel, modelDir } from "./prepare-vision.mjs";
import { openVision, modelId, prompts, axes } from "../dist/src/learning/vision.js";
import { MemorySession } from "../dist/src/learning/memory.js";
import { Journal } from "../dist/src/learning/journal.js";
import { SignageSession } from "../dist/src/illustrator/session.js";
import { LocalSkillSession } from "../dist/src/catalog/local-study.js";
import { readDesign } from "../dist/src/learning/visual-study.js";
import { buildDraft } from "../dist/src/illustrator/draft.js";
import { BriefSchema } from "../dist/src/brief.js";

async function colorControls(model) {
  const results = { cool: 0, warm: 0, abstained: 0 };
  const names = {
    shop: "동네연습상점",
    dental_clinic: "솔길연습치과",
    hospital: "마을연습병원",
    academy: "한빛연습학원",
  };
  for (const [category, businessName] of Object.entries(names)) {
    for (const [primary, accent, key, expected] of [
      ["#113463", "#009483", "cool", 0],
      ["#951C19", "#D05512", "warm", 1],
      ["#695086", "#85578F", "abstained", null],
    ]) {
      const draft = buildDraft(
        BriefSchema.parse({
          category,
          businessName,
          primary,
          accent,
          productionWidthMm: 4000,
          productionHeightMm: 900,
        }),
        "v002"
      );
      const { traits } = await readDesign(model, draft.preview());
      assert.equal(traits.temperature, expected);
      results[key]++;
    }
  }
  return results;
}

// Repeated renders of four synthetic briefs. Count abstentions, not generalization accuracy.
async function sensitivity(model) {
  const examples = {
    dental_clinic: "두리시범치과",
    hospital: "하늘시범병원",
    academy: "슬기시범학원",
    shop: "알뜰시범상점",
  };
  const summary = () => ({ count: 0, held: Object.fromEntries(axes.map((axis) => [axis, 0])) });
  const total = summary(),
    light = summary(),
    dark = summary(),
    byRatio = {};
  for (const ratio of [3.2, 4.8, 6.4]) {
    const group = (byRatio[ratio] = summary());
    for (const [category, businessName] of Object.entries(examples)) {
      for (const inverted of [false, true]) {
        for (const warm of [false, true]) {
          const color = warm ? "#8F1E19" : "#143768";
          const draft = buildDraft(
            BriefSchema.parse({
              category,
              businessName,
              productionWidthMm: 900 * ratio,
              productionHeightMm: 900,
              background: inverted ? color : "#FFFFFF",
              primary: inverted ? "#FFFFFF" : color,
              accent: warm ? (inverted ? "#FFCB66" : "#C85015") : inverted ? "#67E4DE" : "#008374",
            }),
            "v002"
          );
          const { traits } = await readDesign(model, draft.preview());
          assert.equal(traits.temperature, Number(warm));
          for (const sample of [total, group, inverted ? dark : light]) {
            sample.count++;
            for (const axis of axes) if (traits[axis] === null) sample.held[axis]++;
          }
        }
      }
    }
  }
  assert.equal(total.count, 48);
  return { total, light, dark, byRatio };
}

const home = scratch("learning-fixture"),
  root = join(home, "References"),
  folder = join(root, "치과");
prepareReferences(home);
skillFixtures(folder, 7);
const initial = bundleKey(folder);
let fetches = 0,
  calls = 0;
globalThis.fetch = () => {
  fetches++;
  throw Error("인터넷 차단");
};
const runtime = await openVision(checkModel(modelDir()));
const model = {
  async encode(image) {
    calls++;
    return runtime.encode(image);
  },
};
try {
  const session = new LocalSkillSession(root, model);
  const { folder: guide } = await session.invoke({ action: "prepare", category: "dental_clinic", kind: "wall" });
  const read = (name) => readFileSync(join(root, guide, name), "utf8");
  const code = (name) => Number(/번호 (\d{6})/.exec(read(name + ".txt"))[1]);
  assert.equal(calls, 0);
  assert.equal(
    (await session.invoke({ action: "study", approved: [1, 2, 3, 4, 5, 6], code: code("목록") })).stage,
    "candidate"
  );
  assert.equal(calls, 6);
  const report = read("후보.txt");
  assert.match(report, /저장 가능 +장식 밀도/);
  assert.match(report, /저장 가능 +정보 위계/);
  assert.match(report, /보류 +색감/);
  assert(!report.includes("7번"));
  assert(!existsSync(join(root, "Memory")));
  await assert.rejects(
    session.invoke({ action: "save", code: code("후보"), visual: ["temperature"] }),
    /저장 가능/
  );
  await session.invoke({ action: "save", code: code("후보"), keys: ["width"], visual: ["emphasis"] });
  const data = JSON.parse(read("visual.json"));
  assert.deepEqual(
    data.rules.map((x) => x.key),
    ["emphasis"]
  );
  assert.equal(data.rules[0].support.length, 6);
  const make = () => new SignageSession({}, false, undefined, new MemorySession(root, model));
  let active = make(),
    restarts = 0;
  const cycle = await learningCycle({
    root,
    guide,
    send: (name, args) => (name === "signage_memory" ? active.learn(args) : active.invoke(name, args)),
    restart: () => {
      active = make();
      restarts++;
    },
  });
  assert.equal(new Journal(root).read().live.length, 4);
  const db = readFileSync(join(root, "Memory/memory.sqlite"));
  for (const value of ["연습치과", "검증용-", home, "02-", "data:image", "image_embeds", "pixel_values"])
    assert(!db.includes(value));
  assert.equal(bundleKey(folder), initial);
  const oppositePreferences = [await compareLearning(model, true), await compareLearning(model, false)];
  const colors = await colorControls(model);
  const variations = await sensitivity(model);
  assert.equal(fetches, 0);
  console.log(
    JSON.stringify(
      {
        modelId,
        phrases: Object.values(prompts).flat(2).length,
        imagesEncoded: calls,
        networkFetches: fetches,
        examples: 7,
        approved: 6,
        heldOut: 2,
        selected: ["emphasis"],
        restarts,
        cycle,
        oppositePreferences,
        colors,
        variations,
        realIllustrator: false,
      },
      null,
      2
    )
  );
} finally {
  await runtime.close();
}
