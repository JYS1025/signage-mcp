// First-run install from a Git checkout. Only staging and the fixed sibling of the checkout are writable.
import { lstatSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { root, scratch } from "./workspace.mjs";
import { chatConfigs, learningTools, prepareReferences, server, setupChat } from "./chat-workspace.mjs";
import { chatDocuments, instructions, kitDocs } from "./chat-release.mjs";
import { prepareVision } from "./prepare-vision.mjs";
import { managedStamp } from "./update.mjs";
import { pkg } from "./release.mjs";
import { connectedSource, sourceLayout } from "../dist/src/learning/source.js";

const info = (file) => lstatSync(file, { throwIfNoEntry: false });
const conflict = () => Error("기존 SignageMCP 폴더와 설정을 보존했습니다. 새 빈 폴더에서 설치해 주세요.");

function installation(base) {
  const layout = sourceLayout(base);
  const { rules, learn } = kitDocs(true);
  const files = {
    [layout.marker]: layout.id,
    ...Object.fromEntries(
      Object.entries(chatDocuments).map(([name, path]) => [name, readFileSync(join(root, path))])
    ),
    "LEARN.txt": "\ufeff" + learn,
    "START.txt": "\ufeff" + readFileSync(join(root, "docs/GITHUB_START.txt"), "utf8"),
    ...Object.fromEntries(instructions.map((name) => [join("Chat", name), rules])),
  };
  files[".signage-managed"] = managedStamp(pkg.learningVersion, (name) => files[join(...name.split("/"))]);
  return { ...layout, files, configs: chatConfigs(process.execPath, layout.base, false, true) };
}

function verifyExisting({ base, app, files, configs }) {
  connectedSource(base);
  const chat = join(app, "Chat");
  for (const [dir, contents] of [
    [app, files],
    [chat, configs],
  ]) {
    for (const [name, data] of Object.entries(contents)) {
      const path = join(dir, name);
      if (!info(dirname(path))?.isDirectory()) throw conflict();
      const file = info(path);
      if (
        !file?.isFile() ||
        file.nlink !== 1 ||
        file.size !== Buffer.byteLength(data) ||
        !readFileSync(path).equals(Buffer.from(data))
      )
        throw conflict();
    }
  }
}

// Publish only a complete tree. A second run never opens references or rewrites an existing file.
export async function installLearning(base = root, prepare = prepareVision) {
  const layout = installation(base);
  const { app, files, configs } = layout;
  const existing = !!info(app);
  if (existing) verifyExisting(layout);
  await prepare();
  if (!existing) {
    const staging = scratch("signage-setup", dirname(app));
    const chat = join(staging, "Chat");
    mkdirSync(chat, { mode: 0o700 });
    prepareReferences(staging);
    for (const [name, bytes] of Object.entries(files))
      writeFileSync(join(staging, name), bytes, { flag: "wx", mode: 0o600 });
    setupChat(chat, configs);
    if (info(app)) throw conflict();
    renameSync(staging, app);
  }
  verifyExisting(layout);
  return { chat: join(app, "Chat"), existing };
}

// Only enumerate tools. Do not open Illustrator, inspect a drawing or query the user's library.
export async function verifyConnection(base = root) {
  const layout = installation(base);
  verifyExisting(layout);
  const chat = join(layout.app, "Chat");
  const settings = JSON.parse(layout.configs[".mcp.json"]).mcpServers[server];
  const client = new Client({ name: "signage-install-check", version: "1.0.0" });
  try {
    await client.connect(new StdioClientTransport({ ...settings, cwd: chat, stderr: "inherit" }));
    if (client.getServerVersion()?.version !== pkg.learningVersion) throw Error("연결된 학습판 버전이 다릅니다.");
    const { tools } = await client.listTools();
    const actual = tools.map((item) => item.name).sort();
    if (JSON.stringify(actual) !== JSON.stringify([...learningTools].sort()))
      throw Error("학습판 도구 목록이 예상과 다릅니다.");
    const formats = tools.find((item) => item.name === "signage_local_skills").inputSchema.properties?.format
      ?.enum;
    if (!["png", "ai", "pdf", "illustrator"].every((mode) => formats?.includes(mode)))
      throw Error("도면 검토 형식을 확인하지 못했습니다. 학습판의 Chat을 확인하세요.");
    return actual.length;
  } finally {
    await client.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.length !== 2) throw Error("추가 경로와 옵션을 받지 않습니다.");
    const { chat, existing } = await installLearning();
    const count = await verifyConnection();
    console.log(existing ? "기존 간판 학습판을 확인했어요." : "간판 학습판을 준비했어요.");
    console.log(pkg.learningVersion + " 학습판에서 AI·PDF·PNG 사본과 Illustrator 객체 검토를 지원합니다.");
    console.log("다음부터는 같은 Chat에서 ‘간판 프로그램 업데이트해 줘’라고 하세요.");
    console.log("간판 도구 " + count + "개를 확인했어요. 코덱스에서 열 폴더입니다.\n" + chat);
    console.log("이 폴더에서 새 채팅을 열고 아래 한 줄을 보내세요.");
    console.log(readFileSync(join(dirname(chat), "FIRST.txt"), "utf8").trim());
  } catch (error) {
    console.error("학습판 설치를 확인하지 못했습니다.", error.message);
    process.exitCode = 1;
  }
}
