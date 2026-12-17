import {
  app,
  BrowserWindow,
  clipboard,
  ClipboardItem,
  dialog,
  ipcMain,
  nativeTheme,
  safeStorage,
  session,
  shell,
  screen,
} from "electron";
import { join } from "node:path";
import { installMenu, showManual, closeManual } from "./menu.js";
import { openLink, launchAccount, setupSubscription } from "./accounts.js";
import { delivery, externalHost } from "../subscription/exchange.js";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { Assistant, fields, projectId, version } from "./agent.js";
import { Workspace, quick, exportNew } from "./workspace.js";
import { Vault, modelId, provider, activeService } from "./vault.js";
import { DeskError, direct } from "./network.js";
import { isolated } from "./child.js";
import { Catalog, itemId } from "../catalog/catalog.js";
import { application, applyDesign, classifyTool, planTool, queryImage } from "../catalog/agent.js";
import { SkillShelf, focus } from "../catalog/lab.js";
import { digest, source } from "../catalog/features.js";
import { featurePrint } from "../catalog/ocr.js";
import { detectIllustrator } from "../native.js";
import { visualTool } from "./visual.js";
import { Companion } from "./companion.js";

const title = "간판공방";
app.setName(title);
app.commandLine.appendSwitch("disable-background-networking");
app.commandLine.appendSwitch("disable-component-update");
app.commandLine.appendSwitch("disable-sync");
if (!app.commandLine.hasSwitch("user-data-dir"))
  app.setPath("userData", join(app.getPath("appData"), app.isPackaged ? title : title + "-개발"));
const base = join(import.meta.dirname, "../../..");
const index = join(base, "desktop/index.html");
const trusted = pathToFileURL(index).href;
const userId = z.string().uuid();
const target = z.object({ service: activeService, model: modelId });
const noAI = {
  selected: "chatgpt",
  accounts: [],
  ready: { chatgpt: false, claude: false, gemini: false },
};
let win: BrowserWindow | undefined,
  workspace: Workspace,
  catalog: Catalog,
  shelf: SkillShelf,
  companion: Companion,
  assistant: Assistant;
let importing = false,
  illustrating = false;
let compact = true;
let panelFrame: Electron.Rectangle | undefined, studioFrame: Electron.Rectangle | undefined;
function frame(panel: boolean) {
  const area = win ? screen.getDisplayMatching(win.getBounds()).workArea : screen.getPrimaryDisplay().workArea;
  const prior = panel ? panelFrame : studioFrame;
  const width = Math.min(area.width, prior?.width ?? (panel ? 442 : 1350));
  const height = Math.min(area.height, prior?.height ?? (panel ? 870 : 886));
  const x = prior?.x ?? (panel ? area.x + area.width - width - 14 : area.x + Math.round((area.width - width) / 2));
  const y = prior?.y ?? area.y + Math.round((area.height - height) / 2);
  return {
    x: Math.min(area.x + area.width - width, Math.max(area.x, x)),
    y: Math.min(area.y + area.height - height, Math.max(area.y, y)),
    width,
    height,
  };
}
function fitWindow(w: BrowserWindow, panel: boolean) {
  if (w.isFullScreen()) throw new DeskError("전체 화면을 종료한 뒤 창 크기를 전환해 주세요.");
  if (panel === compact) return;
  if (w.isMaximized()) w.unmaximize();
  if (compact) panelFrame = w.getBounds();
  else studioFrame = w.getBounds();
  w.setAlwaysOnTop(false);
  w.setMinimumSize(panel ? 380 : 980, panel ? 570 : 660);
  w.setBounds(frame(panel));
  compact = panel;
}
async function singleCall<T>(f: () => Promise<T>, prompt = false) {
  if (illustrating || workspace.busy) throw new DeskError("다른 Illustrator 요청을 먼저 마쳐 주세요.");
  illustrating = true;
  const wasPinned = !!win?.isAlwaysOnTop();
  if (wasPinned && prompt) win?.setAlwaysOnTop(false);
  try {
    return await f();
  } finally {
    illustrating = false;
    if (wasPinned && prompt && compact) win?.setAlwaysOnTop(true);
  }
}

async function browseFolder(folder: string) {
  if (await shell.openPath(folder)) throw new DeskError("폴더를 열 수 없어요.");
}
async function intake(demo: boolean, batch?: string) {
  if (!win || importing) throw new DeskError("등록 중인 작업이 있어요.");
  importing = true;
  try {
    let folder: string | undefined;
    if (!demo) {
      const result = await dialog.showOpenDialog(win, {
        title: "간판 자료 폴더 등록",
        buttonLabel: "이 폴더 분석",
        message: "하위 폴더의 AI, PDF, PNG, JPG를 복사해 이 컴퓨터에서 분석합니다. 원본은 바꾸지 않습니다.",
        properties: ["openDirectory", "dontAddToRecent"],
        ...(batch ? { defaultPath: catalog.rootOf(batch) } : {}),
      });
      if (result.canceled || !result.filePaths[0]) return null;
      folder = result.filePaths[0];
    }
    const response = z
      .union([
        z.object({ ok: z.literal(true), report: z.unknown() }),
        z.object({ ok: z.literal(false), error: z.string() }),
      ])
      .parse(await isolated(base, "importer", { library: catalog.root, folder }, 600000));
    if (!response.ok) throw new DeskError(response.error);
    return response.report;
  } finally {
    importing = false;
  }
}
function connections() {
  try {
    return assistant.state();
  } catch {
    return { ...noAI, unavailable: true };
  }
}
async function dispatch(command: string, v: Record<string, unknown>) {
  if (!win) throw new DeskError("작업 창을 다시 열어 주세요.");
  switch (command) {
    case "manual":
      return showManual(win);
    case "layout":
      if (illustrating) throw new DeskError("진행 중인 Illustrator 요청을 먼저 마쳐 주세요.");
      return fitWindow(win, z.boolean().parse(v.compact));
    case "pin":
      if (!compact) throw new DeskError("작은 창에서만 고정할 수 있습니다.");
      win.setAlwaysOnTop(z.boolean().parse(v.on));
      return win.isAlwaysOnTop();
    case "aiHost":
      return singleCall(() => companion.status());
    case "aiSelection":
      return singleCall(() => companion.select(v));
    case "aiPlan":
      return singleCall(() => companion.propose(v));
    case "aiApply":
      return singleCall(() => companion.commit(v.ticket), true);
    case "aiClear":
      return singleCall(() => companion.clear());
    case "aiSources":
      return companion.choices(v.selection, v.context);
    case "aiPrompt":
      return assistant.prepareTool(target.parse(v), companion.ai(v.selection, v.prompt));
    case "aiHistory":
      return companion.history();
    case "aiRecord":
      return companion.view(v.id);
    case "aiVisual": {
      const q = target.extend({ illustrator: z.boolean(), id: z.string() }).strict().parse(v);
      const single = async () => {
        if (q.illustrator) return companion.images(q.id);
        const id = projectId.parse(q.id);
        return { before: workspace.picture(id, "v001").png, after: workspace.picture(id, "v002").png };
      };
      const pics = await single();
      return assistant.prepareTool(target.parse(q), await visualTool(pics.after, pics.before));
    }
    case "aiResults":
      return browseFolder(companion.folder(v.id));
    case "aiArchive":
      return singleCall(() => companion.archive(v.id));
    case "start":
      return { doc: workspace.load("sample"), state: connections(), mac: process.platform === "darwin" };
    case "history":
      return workspace.history();
    case "load":
      return workspace.load(projectId.parse(v.id));
    case "compare":
      return workspace.compare(projectId.parse(v.id));
    case "accept":
      return workspace.lineage.accept(userId.parse(v.id));
    case "preview":
      return quick(v.form);
    case "generate":
      return workspace.generate(v.form);
    case "folder":
      return browseFolder(workspace.folder(projectId.parse(v.id)));
    case "save": {
      const args = z
        .object({ id: projectId, version, kind: z.enum(["png", "zip"]) })
        .strict()
        .parse(v);
      const suffix = args.kind === "png" ? (args.version === "v001" ? "초안" : "수정안") : "일러스트레이터";
      const result = await dialog.showSaveDialog(win, {
        title: args.kind === "png" ? "확인용 PNG 저장" : "Illustrator 시험용 묶음 저장",
        defaultPath: join(
          app.getPath("downloads"),
          "간판공방-" + suffix + "-" + new Date().toISOString().replace(/\D/g, "").slice(0, 14) + "." + args.kind
        ),
        filters: [{ name: args.kind.toUpperCase(), extensions: [args.kind] }],
        properties: ["showOverwriteConfirmation", "dontAddToRecent", "createDirectory"],
      });
      if (result.canceled || !result.filePath) return false;
      exportNew(result.filePath, args.kind, workspace.save(args.id, args.version, args.kind));
      return true;
    }
    case "illustrate": {
      const id = projectId.parse(v.id);
      if (illustrating || workspace.busy) throw new DeskError("다른 작업이 진행 중입니다.");
      illustrating = true;
      try {
        const host = await detectIllustrator();
        if (!host.automationAvailable || !host.running)
          throw new DeskError(
            "실행 중인 Illustrator가 없어요. 다른 컴퓨터에서 시험하려면 ‘시험용 ZIP 저장’을 선택해 주세요."
          );
        const confirm = await dialog.showMessageBox(win, {
          type: "warning",
          title,
          message: "빈 Illustrator에서 두 시안을 시험할까요?",
          detail:
            "Pretendard ExtraBold가 필요합니다. 업무 문서가 있으면 실행하지 마세요. 새 폴더에 편집본과 아웃라인 검토본을 저장하고 다시 엽니다. 실기 검증 전인 기능입니다.",
          buttons: ["취소", "빈 창에서 시험"],
          defaultId: 0,
          cancelId: 0,
        });
        if (confirm.response !== 1) return false;
        const folder = await workspace.illustrate(id);
        await browseFolder(folder);
        return true;
      } finally {
        illustrating = false;
      }
    }
    case "state":
      return assistant.state();
    case "link":
      return openLink(v.name);
    case "login":
      return assistant.login(userId.optional().parse(v.id));
    case "cancel":
      assistant.cancel(userId.optional().parse(v.id));
      return;
    case "selectApp":
      return assistant.selectApp(externalHost.parse(v.service), delivery.parse(v.mode));
    case "leaveApp":
      return assistant.leaveApp();
    case "openAccount":
      return launchAccount(externalHost.parse(v.service), delivery.parse(v.mode));
    case "setupAccount":
      return setupSubscription(win, externalHost.parse(v.service));
    case "handoff":
      return assistant.begin(userId.parse(v.id));
    case "transferStatus":
      return assistant.transfer(userId.parse(v.id)).status();
    case "copyApproved": {
      const session = assistant.transfer(userId.parse(v.id));
      if (v.image === true) {
        const png = new Blob([Uint8Array.from(session.picture())], { type: "image/png" });
        await clipboard.write([new ClipboardItem({ "image/png": png })]);
      } else {
        await clipboard.writeText(session.sentence());
      }
      return true;
    }
    case "select":
      return assistant.select(provider.parse(v.service), userId.optional().parse(v.id));
    case "disconnect":
      return assistant.disconnect(provider.parse(v.service), userId.optional().parse(v.id));
    case "models":
      return assistant.list(v.force === true);
    case "prepare":
      return assistant.prepare(v);
    case "submit":
      return assistant.submit(
        userId.parse(v.id),
        (target, result) => workspace.lineage.offer({ kind: "ai", ...target }, result),
        z.string().max(48000).optional().parse(v.answer)
      );
    case "catalog": {
      if (!v.similar) return catalog.page(v.filters);
      const query = queryImage(fields.parse(v.similar));
      return catalog.page(
        v.filters,
        { ...query, embedding: await featurePrint(query.png) },
        v.preferPersonal === true
      );
    }
    case "import":
      return intake(false, userId.optional().parse(v.batch));
    case "seed":
      return intake(true);
    case "review":
      return catalog.revise(itemId.parse(v.id), v.review);
    case "forget": {
      if (importing) throw new DeskError("등록 작업을 마친 후 다시 시도해 주세요.");
      return catalog.forgetFile(itemId.parse(v.id));
    }
    case "forgetBatch":
      return catalog.forgetBatch(userId.parse(v.id));
    case "classify":
      return assistant.prepareTool(target.parse(v), classifyTool(catalog, itemId.parse(v.id)));
    case "study":
      return shelf.study(focus.parse(v.scope));
    case "discover":
      return shelf.discover(source.parse(v.source));
    case "evidence":
      return shelf.evidence(v);
    case "plan":
      return assistant.prepareTool(target.parse(v), planTool(shelf, focus.parse(v.scope)));
    case "publish":
      return shelf.publish(v);
    case "apply": {
      const spec = application.parse(v);
      const result = applyDesign(catalog, shelf, spec);
      return workspace.lineage.offer(
        spec.skill ? { kind: "skill", id: spec.skill } : { kind: "reference", item: spec.item! },
        result
      );
    }
    case "skills":
      return shelf.active();
    case "retire":
      return shelf.retire(digest.parse(v.id));
    case "revealSkill":
      return browseFolder(shelf.load(digest.parse(v.id)).dir);
    default:
      throw new DeskError("지원하지 않는 작업입니다.");
  }
}

function windowOpen() {
  const mac = process.platform === "darwin";
  const w = new BrowserWindow({
    ...frame(true),
    minWidth: 380,
    minHeight: 570,
    show: false,
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#252528" : "#f6f6f8",
    title,
    ...(mac
      ? { titleBarStyle: "hiddenInset", trafficLightPosition: { x: 17, y: 20 } }
      : {
          autoHideMenuBar: true,
          ...(app.isPackaged && process.platform === "win32"
            ? { icon: join(process.resourcesPath, "Studio.png") }
            : {}),
        }),
    webPreferences: {
      preload: join(base, "desktop/preload.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
      spellcheck: false,
      devTools: !app.isPackaged,
      partition: "atelier",
    },
  });
  win = w;
  compact = true;
  w.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  w.webContents.on("will-navigate", (e) => e.preventDefault());
  w.webContents.on("will-attach-webview", (e) => e.preventDefault());
  w.once("ready-to-show", () => w.show());
  w.on("close", (event) => {
    if (illustrating || workspace.busy || importing) {
      event.preventDefault();
      void dialog.showMessageBox(w, {
        message: "진행 중인 작업을 저장한 후 창을 닫아 주세요.",
        buttons: ["확인"],
      });
    }
  });
  w.on("closed", () => {
    closeManual();
    assistant.cancel();
    win = undefined;
  });
  void w.loadFile(index);
}
async function start() {
  await app.whenReady();
  process.chdir(base);
  const home = app.getPath("userData");
  workspace = new Workspace(join(home, "Projects"), base);
  catalog = new Catalog(join(home, "Library"));
  shelf = new SkillShelf(catalog);
  companion = new Companion(base, join(home, "Illustrator"), catalog, shelf);
  const vault = new Vault(join(home, "Private"), {
    enabled: () =>
      safeStorage.isEncryptionAvailable() &&
      (process.platform !== "linux" || safeStorage.getSelectedStorageBackend() !== "basic_text"),
    encrypt: (raw) => safeStorage.encryptString(raw),
    decrypt: (bytes) => safeStorage.decryptString(bytes),
  });
  assistant = new Assistant(
    vault,
    direct,
    async (url) => {
      const u = new URL(url);
      if (u.origin !== "https://auth.openai.com" || u.pathname !== "/api/accounts/authorize") throw Error();
      await shell.openExternal(url);
    },
    async (id, v) => workspace.picture(id, v)
  );
  const local = session.fromPartition("atelier");
  local.setPermissionCheckHandler(() => false);
  local.setPermissionRequestHandler((_wc, _name, callback) => callback(false));
  local.webRequest.onBeforeRequest({ urls: ["http://*/*", "https://*/*", "ws://*/*", "wss://*/*"] }, (_, cb) =>
    cb({ cancel: true })
  );
  local.on("will-download", (e) => e.preventDefault());
  ipcMain.handle("atelier", async (evt, command: unknown, payload: unknown) => {
    try {
      if (
        !win ||
        evt.sender !== win.webContents ||
        evt.senderFrame !== win.webContents.mainFrame ||
        evt.senderFrame.url !== trusted
      )
        throw Error();
      const data = await dispatch(z.string().max(24).parse(command), z.record(z.unknown()).parse(payload));
      return { ok: true, data };
    } catch (e) {
      if (e instanceof DeskError) return { ok: false, error: e.message, action: e.action };
      if (e instanceof z.ZodError)
        return { ok: false, error: "입력을 확인해 주세요. 이 형식으로는 처리할 수 없어요." };
      return { ok: false, error: "작업을 완료하지 못했어요. 입력과 저장 공간을 확인해 주세요." };
    }
  });
  installMenu(() => win);
  windowOpen();
  app.on("activate", () => {
    if (!win) windowOpen();
  });
  app.on("second-instance", () => {
    if (win?.isMinimized()) win.restore();
    win?.focus();
  });
  app.on("window-all-closed", () => app.quit());
  app.once("will-quit", () => {
    void companion.close();
    assistant.cancel();
    catalog.close();
  });
}
if (!app.requestSingleInstanceLock()) app.quit();
else
  void start().catch(() => {
    dialog.showErrorBox(
      title,
      "앱을 시작할 수 없어요. 로컬 폴더와 저장 공간을 확인해 주세요. 기존 작업은 삭제하지 않았습니다."
    );
    app.quit();
  });
