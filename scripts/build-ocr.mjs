import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { workDir, scratch } from "./workspace.mjs";
if (process.platform === "darwin") {
  const target = process.arch === "arm64" ? "arm64" : "x86_64";
  const output = join(workDir("native"), "signage-ocr");
  execFileSync(
    "swiftc",
    [
      "-parse-as-library",
      "-O",
      "-target",
      target + "-apple-macosx13.0",
      "-module-cache-path",
      scratch("signage-swift"),
      "native/SignageOCR.swift",
      "-o",
      output,
    ],
    { stdio: "inherit" }
  );
  execFileSync("codesign", ["--force", "--sign", "-", output], { stdio: "inherit" });
  execFileSync("codesign", ["--verify", "--strict", output], { stdio: "inherit" });
}
