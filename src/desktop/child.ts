import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { DeskError } from "./network.js";

export async function isolated(base: string, operation: "importer" | "worker", input: unknown, timeoutMs: number) {
  const worker = resolve(base, "dist/src/desktop/" + operation + ".js");
  const env: NodeJS.ProcessEnv = {};
  for (const key of [
    "HOME",
    "PATH",
    "SystemRoot",
    "CommonProgramFiles",
    "ProgramFiles",
    "ProgramFiles(x86)",
    "USERPROFILE",
    "TMPDIR",
    "TEMP",
    "TMP",
    "LANG",
  ])
    if (process.env[key]) env[key] = process.env[key];
  if (process.versions.electron) env.ELECTRON_RUN_AS_NODE = "1";
  const bytes = await new Promise<string>((done, fail) => {
    // No shell, account credentials, arbitrary Node flags or customer text in the process list.
    const proc = spawn(process.execPath, [worker], {
      cwd: base,
      env,
      windowsHide: true,
      stdio: ["pipe", "pipe", "ignore"],
    });
    const timeout = setTimeout(() => {
      proc.kill();
      fail(
        new DeskError(
          operation === "importer"
            ? "자료 등록 시간이 지났어요. 폴더를 더 작게 나눠서 등록해 주세요."
            : "응답 시간이 지났어요. 다시 실행하기 전에 작업 폴더와 Illustrator를 확인해 주세요."
        )
      );
    }, timeoutMs);
    let out = "";
    proc.stdout.setEncoding("utf8");
    proc.stdout.on("data", (chunk: string) => {
      out += chunk;
      if (out.length > 1024 * 1024) proc.kill();
    });
    proc.once("error", () => {
      clearTimeout(timeout);
      fail(new DeskError("작업 처리기를 실행할 수 없어요."));
    });
    proc.once("close", (code) => {
      clearTimeout(timeout);
      if (code === 0) done(out);
      else fail(new DeskError("작업 처리기가 중단되었어요. 저장된 이전 자료는 유지됩니다."));
    });
    proc.stdin.on("error", () => {});
    proc.stdin.end(JSON.stringify(input));
  });
  return JSON.parse(bytes) as unknown;
}
