// Packaging and the offline verifier consume the same release manifest.
import { pkg } from "./release.mjs";

export const chatDocuments = {
  "GUIDE.pdf": "docs/guides/setup.pdf",
  "PHRASES.txt": "docs/guides/setup-prompts.txt",
};

export const instructions = ["AGENTS.md", "CLAUDE.md", "GEMINI.md"];
export const nodeVersion = "24.24.0";

// https://nodejs.org/dist/v24.24.0/SHASUMS256.txt
export function chatRelease(windows) {
  const target = windows ? "windows-x64" : "mac-arm64";
  const runtime = windows ? "win-x64" : "darwin-arm64";
  const release = "node-v" + nodeVersion + "-" + runtime;
  return {
    target,
    release,
    name: "SignageMCP-" + pkg.chatVersion + "-" + target + ".zip",
    archive: release + (windows ? ".zip" : ".tar.gz"),
    digest: windows
      ? "97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc"
      : "a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14",
  };
}
