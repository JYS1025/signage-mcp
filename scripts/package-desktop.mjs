import { manualHtml } from "./desktop-manual.mjs";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, renameSync } from "node:fs";
import { join, dirname } from "node:path";
import { createRequire } from "node:module";
import { archiveRelease, exec, file, installFiles, licenses, pkg, stageBuild, verifyTree } from "./release.mjs";
import { Resvg } from "@resvg/resvg-js";
import { windowsRuntime } from "./windows-runtime.mjs";
const windows = process.argv[2] === "--windows";
if (process.argv.length !== (windows ? 3 : 2)) throw Error("잘못된 빌드 옵션입니다.");
const require = createRequire(import.meta.url);
if (process.platform !== "darwin" || process.arch !== "arm64")
  throw Error("패키지 빌드 호스트는 Apple Silicon Mac이어야 합니다.");
const bundleName = "간판공방",
  executable = "SignageStudio";
const runtime = dirname(require.resolve("electron/package.json"));
if (!windows && !existsSync(join(runtime, "dist/Electron.app"))) throw Error("먼저 desktop:setup을 실행하세요.");
if (!windows) exec(process.execPath, ["scripts/build-ocr.mjs"]);
const platform = windows ? "windows" : "mac";
const build = stageBuild(platform, windows);
const contents = join(build, bundleName + ".app/Contents");
const app = windows ? join(build, executable) : dirname(contents),
  resources = windows ? join(app, "resources") : join(contents, "Resources"),
  dest = join(resources, "app");
if (windows) {
  const { target } = windowsRuntime(true);
  exec("unzip", ["-q", target, "-d", app]);
  renameSync(join(app, "electron.exe"), join(app, executable + ".exe"));
  rmSync(join(resources, "default_app.asar"));
  file(
    join(resources, "Studio.png"),
    new Resvg(readFileSync("desktop/mark.svg"), {
      fitTo: { mode: "width", value: 256 },
      font: { loadSystemFonts: false },
    })
      .render()
      .asPng()
  );
} else {
  exec("ditto", ["--noextattr", "--noqtn", join(runtime, "dist/Electron.app"), app]);
  const plist = join(contents, "Info.plist");
  exec("plutil", ["-remove", "ElectronAsarIntegrity", plist]);
  for (const key of [
    "NSAudioCaptureUsageDescription",
    "NSBluetoothAlwaysUsageDescription",
    "NSBluetoothPeripheralUsageDescription",
    "NSCameraUsageDescription",
    "NSMicrophoneUsageDescription",
    "NSAppTransportSecurity",
  ])
    exec("plutil", ["-remove", key, plist]);
  exec("plutil", [
    "-insert",
    "NSAppleEventsUsageDescription",
    "-string",
    "사용자가 선택한 Illustrator 객체의 속성을 읽고 확인 후 새 문서나 작업 복사본에서만 편집합니다.",
    plist,
  ]);
  const props = {
    CFBundleDisplayName: bundleName,
    CFBundleName: bundleName,
    CFBundleExecutable: executable,
    CFBundleIdentifier: "com.local.signagestudio",
    CFBundleShortVersionString: pkg.version,
    CFBundleVersion: pkg.version,
    CFBundleIconFile: "Studio.icns",
    LSApplicationCategoryType: "public.app-category.graphics-design",
  };
  for (const [key, v] of Object.entries(props)) exec("plutil", ["-replace", key, "-string", v, plist]);
  renameSync(join(contents, "MacOS/Electron"), join(contents, "MacOS", executable));
  for (const file of ["default_app.asar", "electron.icns"]) rmSync(join(resources, file));
  const icons = join(build, "Studio.iconset");
  mkdirSync(icons);
  for (const size of [16, 32, 128, 256, 512])
    for (const x of [1, 2]) {
      const image = new Resvg(readFileSync("desktop/mark.svg"), {
        fitTo: { mode: "width", value: size * x },
        font: { loadSystemFonts: false },
      })
        .render()
        .asPng();
      file(join(icons, "icon_" + size + "x" + size + (x === 1 ? "" : "@2x") + ".png"), image);
    }
  exec("iconutil", ["-c", "icns", "-o", join(resources, "Studio.icns"), icons]);
}
mkdirSync(dest);
const includes = [
  "dist/src",
  "assets/fonts/OFL.txt",
  "assets/fonts/Pretendard-ExtraBold.otf",
  ...[
    "checkpoint",
    "inventory",
    "signage",
    "selection",
    "modify",
    "confirm",
    "approve",
    "menu-confirm",
    "menu",
    "start-document",
    "lesson",
  ].map((s) => "jsx/" + s + ".jsx"),
  ...[
    "accounts.js",
    "delivery.js",
    "companion.js",
    "companion.css",
    "chatgpt-logo-white.svg",
    "index.html",
    "mark.svg",
    "pages.css",
    "pages.js",
    "history.js",
    "library.js",
    "reference.js",
    "skills.js",
    "preload.cjs",
    "studio.js",
    "style.css",
    "ui.js",
  ].map((s) => "desktop/" + s),
  ...["brief.json", "comparison.json", "review.html", "run-signage.jsx", "v001", "v002"].map(
    (s) => "examples/dental/" + s
  ),
  "vendor/Illustrator-MCP/LICENSE",
  ...(windows ? [] : [".work/native/signage-ocr"]),
  ".work/mcp/dist",
  ".work/mcp/illustrator-scripts",
  ".work/mcp/package.json",
  ".work/mcp/LICENSE",
  ".work/mcp/templates",
];
const modules = installFiles(build, dest, includes);
file(join(dest, "desktop/manual.html"), Buffer.from(manualHtml()));
file(
  join(dest, "package.json"),
  JSON.stringify(
    {
      ...Object.fromEntries(
        ["name", "productName", "version", "type", "imports", "private"].map((k) => [k, pkg[k]])
      ),
      main: pkg.desktopMain,
    },
    null,
    2
  )
);
const licensesAt = windows ? app : join(runtime, "dist");
cpSync(join(licensesAt, "LICENSE"), join(resources, "LICENSE.Electron.txt"));
if (!windows) cpSync(join(licensesAt, "LICENSES.chromium.html"), join(resources, "LICENSES.chromium.html"));
const licenseLines = [
  "간판공방 · 외부 구성 요소",
  windows
    ? "Electron 및 Chromium 고지는 실행 파일과 함께 있는 LICENSE 파일을 참조하세요."
    : "Electron 및 Chromium 고지는 이 폴더의 LICENSE 파일을 참조하세요.",
  "Illustrator-MCP MIT 651cd05 · app/vendor/Illustrator-MCP/LICENSE (로컬 경로 호환, 브리지 단일 실행 패치 적용)",
  "Pretendard ExtraBold · app/assets/fonts/OFL.txt",
  "ChatGPT 로그인 버튼 표식 · OpenAI Sign in with ChatGPT 웹 가이드 공식 버튼 자산",
  "https://developers.openai.com/assets/siwc/sign-in-buttons/chatgpt-logo-white.svg",
  "패키지별 저작권과 전문은 app/node_modules의 해당 패키지 내 고지를 참조하세요.",
  "",
];
file(join(resources, "Third-Party.txt"), licenses(modules, windows, licenseLines));
verifyTree(dest);
if (!windows) {
  exec("codesign", ["--force", "--deep", "--sign", "-", app]);
  exec("codesign", ["--verify", "--strict", "--deep", "--verbose=2", app]);
}
// Keep only the distributable. The unpacked application and intermediate dependencies are disposable.
const name = executable + "-" + pkg.version + (windows ? "-windows-x64.zip" : "-mac-arm64.zip");
console.log(JSON.stringify(archiveRelease(app, name, platform, !windows), null, 2));
