import { app, BrowserWindow, Menu, dialog, nativeTheme, screen } from "electron";
import { join } from "node:path";
import { DeskError } from "./network.js";

let manual: BrowserWindow | undefined;
export function closeManual() {
  if (manual && !manual.isDestroyed()) manual.destroy();
}
// No preload or script execution in the offline manual. Only same-document anchors are allowed.
export async function showManual(owner: BrowserWindow) {
  if (manual && !manual.isDestroyed()) {
    if (manual.isMinimized()) manual.restore();
    manual.show();
    return;
  }
  const area = screen.getDisplayMatching(owner.getBounds()).workArea;
  const width = Math.min(area.width, 1120),
    height = Math.min(area.height, 900);
  const help = new BrowserWindow({
    parent: owner,
    title: "간판공방 시작하기",
    width,
    height,
    minWidth: 370,
    minHeight: 440,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#1f1f22" : "#ffffff",
    webPreferences: {
      partition: "atelier",
      javascript: false,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      webviewTag: false,
      devTools: false,
    },
  });
  manual = help;
  help.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  help.webContents.on("will-navigate", (e) => e.preventDefault());
  help.webContents.on("will-attach-webview", (e) => e.preventDefault());
  help.webContents.on("before-input-event", (e, key) => {
    if (key.type === "keyDown" && key.key === "Escape") {
      e.preventDefault();
      help.close();
    }
  });
  help.once("closed", () => {
    if (manual === help) manual = undefined;
  });
  try {
    const base = join(import.meta.dirname, "../../..");
    const page = app.isPackaged ? join(base, "desktop/manual.html") : join(base, "dist/manual.html");
    await help.loadFile(page);
    if (!help.isDestroyed()) help.show();
  } catch {
    if (!help.isDestroyed()) help.destroy();
    throw new DeskError("그림 안내를 열 수 없습니다. 배포용 파일의 시작하기 문서를 확인하세요.");
  }
}

export function installMenu(current: () => BrowserWindow | undefined) {
  const item = (label: string, key: string, accelerator?: string): Electron.MenuItemConstructorOptions => ({
    label,
    accelerator,
    click: () => {
      const win = current();
      if (win && !win.isDestroyed() && !manual?.isFocused()) win.webContents.send("studio-menu", key);
    },
  });
  const size = (amount: number) => {
    const win = current();
    if (!win) return;
    const wc = (manual?.isFocused() ? manual : win).webContents;
    wc.setZoomFactor(
      amount ? Math.min(1.25, Math.max(0.9, Math.round((wc.getZoomFactor() + amount) * 100) / 100)) : 1
    );
  };
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(process.platform === "darwin"
        ? [
            {
              label: app.getName(),
              submenu: [
                { role: "about" as const },
                { type: "separator" as const },
                item("AI 연결…", "account", "CmdOrCtrl+,"),
                { type: "separator" as const },
                { role: "hide" as const },
                { role: "quit" as const },
              ],
            },
          ]
        : []),
      {
        label: "파일",
        submenu: [
          item("새 작업", "new", "CmdOrCtrl+N"),
          item("시안 저장", "save", "CmdOrCtrl+S"),
          item("PNG 저장…", "export", "CmdOrCtrl+Shift+S"),
          { type: "separator" },
          item("자료실에서 찾기", "find", "CmdOrCtrl+F"),
          ...(process.platform !== "darwin" ? [item("AI 연결…", "account", "CmdOrCtrl+,")] : []),
        ],
      },
      {
        label: "편집",
        submenu: [
          { role: "undo" },
          { role: "redo" },
          { type: "separator" },
          { role: "cut" },
          { role: "copy" },
          { role: "paste" },
          { role: "selectAll" },
        ],
      },
      {
        label: "보기",
        submenu: [
          item("Illustrator 도우미", "panel", "CmdOrCtrl+Shift+0"),
          item("시안 만들기", "editor", "CmdOrCtrl+1"),
          item("작업 기록", "history", "CmdOrCtrl+2"),
          item("자료실", "library", "CmdOrCtrl+3"),
          item("디자인 스킬", "skills", "CmdOrCtrl+4"),
          { type: "separator" },
          item("사이드바 보기 전환", "sidebar", "CmdOrCtrl+Alt+S"),
          item("간판 정보 보기 전환", "inspector", "CmdOrCtrl+Alt+I"),
          { type: "separator" },
          { label: "확대", accelerator: "CmdOrCtrl+=", click: () => size(0.125) },
          { label: "축소", accelerator: "CmdOrCtrl+-", click: () => size(-0.125) },
          { label: "원래 크기", accelerator: "CmdOrCtrl+0", click: () => size(0) },
          { role: "togglefullscreen" },
        ],
      },
      { label: "창", submenu: [{ role: "minimize" }, { role: "close" }] },
      {
        label: "도움말",
        submenu: [
          item("간판공방 사용 방법", "help", process.platform === "darwin" ? "Cmd+Shift+/" : "F1"),
          {
            label: "그림으로 따라 하기",
            click: () => {
              const win = current();
              if (win)
                void showManual(win).catch(() =>
                  dialog.showErrorBox("간판공방", "시작하기 문서를 확인해 주세요.")
                );
            },
          },
        ],
      },
    ])
  );
}
