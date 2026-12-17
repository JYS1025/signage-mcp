import { app, type BrowserWindow, dialog, shell } from "electron";
import { join } from "node:path";
import { lstatSync } from "node:fs";
import { type ExternalHost, type Delivery } from "../subscription/exchange.js";
import { addAntigravity, googlePath, makeClaudeExtension, launchSpec } from "../subscription/integration.js";
import { DeskError } from "./network.js";

const links = {
  usage: "https://chatgpt.com/settings/usage",
  claude: "https://claude.ai/new",
  gemini: "https://gemini.google.com/app",
  claudeInstall: "https://claude.com/download",
  googleInstall: "https://antigravity.google/download/",
  claudeHelp:
    "https://support.claude.com/en/articles/10949351-getting-started-with-local-mcp-servers-on-claude-desktop",
  googleHelp: "https://antigravity.google/docs/mcp/",
  help: "https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites",
} as const;

export function openLink(name: unknown) {
  if (typeof name !== "string" || !Object.hasOwn(links, name)) throw new DeskError("허용되지 않은 주소입니다.");
  return shell.openExternal(links[name as keyof typeof links]);
}

// Never pass a project path, prompt, code or credential in a URL, command
// argument or launch environment. The user chooses when to paste in a chat.
export async function launchAccount(host: ExternalHost, mode: Delivery) {
  if (mode === "copy") {
    await openLink(host);
    return { opened: true };
  }
  const claude = host === "claude";
  const macName = claude ? "Claude.app" : "Antigravity.app";
  const local = process.env.LOCALAPPDATA;
  const candidates =
    process.platform === "darwin"
      ? [join("/Applications", macName), join(app.getPath("home"), "Applications", macName)]
      : process.platform === "win32" && local
        ? claude
          ? [join(local, "AnthropicClaude", "claude.exe"), join(local, "Programs", "Claude", "Claude.exe")]
          : [join(local, "Programs", "Antigravity", "Antigravity.exe")]
        : [];
  for (const file of candidates) {
    try {
      const stat = lstatSync(file);
      if (stat.isSymbolicLink() || !(process.platform === "darwin" ? stat.isDirectory() : stat.isFile())) continue;
      if (!(await shell.openPath(file))) return { opened: true };
    } catch {
      /* A desktop product may be installed elsewhere. Don't guess a URL scheme. */
    }
  }
  return { opened: false };
}
export async function setupSubscription(owner: BrowserWindow, host: ExternalHost) {
  const claude = host === "claude";
  const home = app.getPath("home");
  const base = join(import.meta.dirname, "../../..");
  const answer = await dialog.showMessageBox(owner, {
    type: "question",
    title: app.getName(),
    message: claude ? "Claude Desktop용 확장을 만들까요?" : "Antigravity에 간판공방 도구를 추가할까요?",
    detail: claude
      ? "이 컴퓨터의 앱 경로가 담긴 확장 파일을 만듭니다. Claude에서 설치를 확인해 주세요. 다른 기기에서는 그 기기에서 새로 만드세요."
      : "이 기기의 모든 Antigravity 프로젝트에서 간판공방 도구를 쓸 수 있게 됩니다. 기존 설정은 같은 폴더에 백업하고 간판공방만 추가합니다. 다른 항목은 바꾸지 않습니다.\n\n" +
        googlePath(home),
    buttons: ["취소", claude ? "확장 만들기" : "도구 추가"],
    cancelId: 0,
    defaultId: 0,
  });
  if (answer.response !== 1 || owner.isDestroyed()) return { cancelled: true };
  if (claude) {
    const file = makeClaudeExtension(app.getPath("userData"), base, process.execPath);
    // Ask the OS to offer the extension to Claude. A machine without the
    // file association can still pick the same file via Install Extension.
    shell.showItemInFolder(file);
    return { created: true };
  }
  return addAntigravity(home, launchSpec(base, process.execPath, "gemini"));
}
