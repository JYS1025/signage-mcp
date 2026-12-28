// One bounded child process per PDF-compatible file. Only bytes cross the pipe, never a source path.
// A bad file must not write to the MCP stream or leave its parser active after timeout.
import { fork } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { RenderedPage } from "./decode.js";
import { completeOutput } from "./artwork.js";

const entry = fileURLToPath(import.meta.url);
if (process.argv[1] === entry && process.send) {
  process.once("message", async (bytes: Buffer) => {
    try {
      const { decodeArtwork } = await import("./decode.js");
      const pages = await decodeArtwork(bytes);
      if (
        pages.reduce((sum, p) => sum + p.board.preview.length, 0) > 24 * 1024 ** 2 ||
        pages.reduce((sum, p) => sum + p.structure.frames.length, 0) > 16000
      )
        throw Error();
      process.send!(pages, undefined, undefined, () => process.disconnect());
    } catch {
      process.exitCode = 1;
      if (process.connected) process.disconnect();
    }
  });
}

export function readOutput(bytes: Buffer, timeoutMs = 20000): Promise<RenderedPage[]> {
  if (!completeOutput(bytes)) return Promise.reject(Error("pdf"));
  return new Promise((resolve, reject) => {
    const child = fork(entry, [], {
      serialization: "advanced",
      stdio: ["ignore", "ignore", "ignore", "ipc"],
      execArgv: ["--max-old-space-size=512"],
      env: {
        LANG: "en_US.UTF-8",
        SystemRoot: process.env.SystemRoot,
        WINDIR: process.env.WINDIR,
        TMPDIR: process.env.TMPDIR,
        TEMP: process.env.TEMP,
        TMP: process.env.TMP,
        DISABLE_SYSTEM_FONTS_LOAD: "1",
      },
    });
    let result: RenderedPage[] | undefined;
    const fail = () => {
      clearTimeout(timer);
      child.kill("SIGKILL");
      reject(Error("pdf"));
    };
    const timer = setTimeout(fail, timeoutMs);
    child.once("error", fail);
    child.once("message", (data: RenderedPage[]) => {
      result = data;
    });
    child.once("exit", (code) => {
      clearTimeout(timer);
      if (code === 0 && result?.length) resolve(result);
      else reject(Error("pdf"));
    });
    child.send(bytes, (err) => {
      if (err) fail();
    });
  });
}
