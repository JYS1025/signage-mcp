import { resolve } from "node:path";
import { BriefSchema, example, parseKorean } from "./brief.js";
import { readLocal, restore, verify } from "./checkpoint.js";
import { detectIllustrator } from "./native.js";
import { runProject } from "./project.js";
import { shape } from "./font.js";

function brief(args: string[]) {
  if (args.length === 0) return parseKorean(example);
  if (args.length === 2 && args[0] === "--brief")
    return BriefSchema.parse(JSON.parse(readLocal(resolve(args[1]!), 65536).toString("utf8")));
  if (args.length === 2 && args[0] === "--ko") return parseKorean(args[1]!);
  throw Error('예제, --brief fixtures/dental.json 또는 --ko "가로 4m 세로 90cm 서울바른치과"를 사용하세요.');
}
async function main() {
  const [command, ...args] = process.argv.slice(2);
  const report = (v: unknown) => console.log(JSON.stringify(v, null, 2));
  if (command === "doctor") {
    const local = shape("서울바른치과", 100, 0);
    return report({
      node: process.version,
      arch: process.arch,
      host: await detectIllustrator(),
      localFont: local.font,
      glyphs: local.glyphs.map((g) => g.id),
      illustratorFontChecked: false,
      autoLaunch: false,
    });
  }
  if (command === "demo" || command === "illustrator") {
    const b = brief(args);
    const result = await runProject(b, command === "demo" ? "mock" : "illustrator");
    console.log(
      result.mode === "mock"
        ? "로컬 모의 시안 · Illustrator 실행 및 AI 파일 없음"
        : "Illustrator 재열기 검증 완료 · 제작 승인 전"
    );
    report(result);
    return;
  }
  if (command === "verify" && args.length === 1) return report(verify(resolve(args[0]!)));
  if (command === "kit" && args.length === 1) {
    const { packageFixture } = await import("./kit.js");
    return report(packageFixture(resolve(args[0]!)));
  }
  if (command === "check-proof" && args.length === 2) {
    const { checkProof } = await import("./proof.js");
    return report(checkProof(resolve(args[0]!), resolve(args[1]!)));
  }
  if (command === "restore" && args.length === 1) return report({ restored: restore(resolve(args[0]!)) });
  if (command === "stage" && args.length === 1 && args[0]?.trim()) {
    const { stageFolder } = await import("./staging.js");
    return report(await stageFolder(args[0]));
  }
  if (command === "refs" && args.length <= 1) {
    const { fixturesIndex } = await import("./reference.js");
    return report(fixturesIndex(args[0]));
  }
  if (command === "search" && args.length >= 1) {
    const { searchIndex } = await import("./reference.js");
    return report(searchIndex(resolve(args[0]!), brief(args.slice(1))));
  }
  throw Error(
    "명령을 확인하세요. doctor | demo | illustrator | kit <모의 결과> | check-proof <모의 결과> <실기 결과> | verify <버전 폴더> | restore <버전 폴더> | stage <원본 폴더> | refs [버전 폴더] | search <색인 폴더> [--ko 문장]"
  );
}
main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = String(error).includes("BLOCKED") ? 2 : 1;
});
