import { $, wait, call } from "./ui.js";
import { libraryPage } from "./library.js";
import { openHistory } from "./history.js";
import { openSkills } from "./skills.js";

const headings = {
  source: "전체 자료",
  category: "전체 업종",
  mood: "분위기",
  kind: "간판 종류",
  shape: "비율",
  tint: "주요 색",
  tone: "배경",
  logo: "로고",
  format: "파일 형식",
  state: "확인 상태",
};

export function sections(studio) {
  async function apply(args, close = () => {}) {
    const result = await wait("현재 시안과 대조하고 배치를 확인하고 있어요", () =>
      call("apply", { ...args, form: studio.form() })
    );
    close();
    await studio.proposal(result, "디자인 제안 · " + result.reference);
  }

  const context = { ...studio, page: $("#page"), headings, apply };
  const openLibrary = libraryPage(context);
  return {
    async open(tab, opts) {
      if (tab === "library") return openLibrary(opts);
      if (tab === "history") return openHistory(context);
      if (tab === "skills") return openSkills(context);
    },
  };
}
