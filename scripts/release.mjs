import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  rmSync,
  renameSync,
  lstatSync,
  statSync,
} from "node:fs";
import { join, dirname, basename } from "node:path";

import { root, scratch, generated, workDir, fileHash, bundleKey, unchanged } from "./workspace.mjs";
export const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
export const exec = (cmd, args, cwd = root) => execFileSync(cmd, args, { cwd, stdio: "inherit" });
export const file = (p, value) => writeFileSync(p, value, { flag: "wx" });
export function stageBuild(platform, windows, config = "tsconfig.json") {
  const build = scratch("pack-" + platform, workDir());
  // Compile into a new folder so stale files under the checkout's dist/ cannot enter a release.
  exec(process.execPath, [
    "node_modules/typescript/bin/tsc",
    "-p",
    config,
    "--outDir",
    join(build, "dist"),
    "--sourceMap",
    "false",
  ]);
  const installed = join(build, "deps");
  mkdirSync(installed);
  for (const p of ["package.json", "pnpm-lock.yaml"]) cpSync(p, join(installed, p));
  if (windows)
    file(join(installed, "pnpm-workspace.yaml"), "supportedArchitectures:\n  os: [win32]\n  cpu: [x64]\n");
  exec(
    "corepack",
    [
      "pnpm",
      "install",
      "--prod",
      "--ignore-scripts",
      windows ? "--prefer-offline" : "--offline",
      "--frozen-lockfile",
      "--config.node-linker=hoisted",
    ],
    installed
  );
  return build;
}

export function installFiles(build, dest, includes) {
  const installed = join(build, "deps");
  for (const p of includes) {
    cpSync(p.startsWith("dist/") ? join(build, p) : p, join(dest, p), {
      recursive: true,
      errorOnExist: true,
      force: false,
      filter: (f) => {
        if (lstatSync(f).isSymbolicLink()) throw Error("앱 리소스에 심볼릭 링크가 있습니다. " + f);
        return !/(\.map|\.log|\.d\.ts|\.sqlite|\.DS_Store)$|mock-server|(?:^|\/)\.env/.test(f);
      },
    });
  }
  const modules = join(dest, "node_modules");
  renameSync(join(installed, "node_modules"), modules);
  for (const name of [".bin", ".pnpm", ".modules.yaml", ".pnpm-workspace-state-v1.json"])
    rmSync(join(modules, name), { recursive: true, force: true });
  // These are dev-only files from the fresh production install. Keep licenses, fonts and PDF worker assets.
  for (const entry of readdirSync(modules, { recursive: true, withFileTypes: true })) {
    if (entry.isFile() && /(?:\.map|\.d\.[cm]?ts)$/.test(entry.name)) rmSync(join(entry.parentPath, entry.name));
  }
  for (const name of ["electron", "axe-core", "playwright-core", "pdf-lib", "typescript", "prettier"])
    if (existsSync(join(modules, name))) throw Error("개발 의존성 혼입 " + name);
  return modules;
}

export function licenses(modules, windows, licenseLines) {
  function gather(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
      const p = join(dir, entry.name);
      if (entry.name.startsWith("@")) {
        gather(p);
        continue;
      }
      if (!existsSync(join(p, "package.json"))) continue;
      const info = JSON.parse(readFileSync(join(p, "package.json"), "utf8"));
      const licenses = readdirSync(p).filter((f) => /^(licen[sc]e|copying|copyright|notice)/i.test(f));
      licenseLines.push([info.name, info.version, String(info.license || ""), licenses.join(",")].join("  "));
      if (existsSync(join(p, "node_modules"))) gather(join(p, "node_modules"));
    }
  }
  gather(modules);
  const mitText = readFileSync("vendor/Illustrator-MCP/LICENSE", "utf8");
  const prefix = basename(dirname(modules)) + "/node_modules/";
  const start = mitText.indexOf("Permission is hereby");
  if (start < 0) throw Error("MIT 사용 조건을 확인하세요.");
  licenseLines.push(
    "",
    "원본 소스 · @resvg/resvg-js 및 " + (windows ? "win32-x64-msvc" : "darwin-arm64") + " (MPL-2.0)",
    "https://github.com/yisibl/resvg-js/tree/9ca058462ac529120c8cc84ddcd6fef644cc5406",
    ...(!existsSync(join(modules, "@napi-rs/canvas"))
      ? []
      : [
          "@napi-rs/canvas-" +
            (windows ? "win32-x64-msvc" : "darwin-arm64") +
            " · " +
            prefix +
            "@napi-rs/canvas/LICENSE",
          "brotli의 Google 코드 · " +
            prefix +
            "brotli/dec 내 개별 고지와 " +
            prefix +
            "pdfjs-dist/LICENSE (Apache-2.0)",
        ]),
    "",
    "fontkit, dfa, brotli · MIT · Devon Govett",
    "https://github.com/foliojs/fontkit · https://github.com/devongovett/dfa · https://github.com/devongovett/brotli.js",
    mitText.slice(start)
  );
  return licenseLines.join("\n") + "\n";
}

export function verifyTree(dest) {
  for (const rel of readdirSync(dest, { recursive: true })) {
    if (/(^|\/)(?:\.env.*|accounts\.v1|.*\.ai|.*\.sqlite.*|\.git|private|output|\.npmrc|\.log)$/.test(rel))
      throw Error("허용되지 않은 앱 파일 " + rel);
    if (lstatSync(join(dest, rel)).isSymbolicLink()) throw Error("외부 의존 링크 " + rel);
  }
}

// Reuse an intact archive when every input is identical. Only macOS app bundles need ditto.
export function archiveRelease(app, name, platform, macApp = false) {
  const build = dirname(app);
  const id = platform + "-" + bundleKey(app);
  const releases = workDir("releases");
  const prior = readdirSync(releases).find(
    (item) =>
      item.startsWith(id + "-") && unchanged(join(releases, item)) && existsSync(join(releases, item, name))
  );

  function archive() {
    const zip = join(build, name);
    if (!macApp) exec("zip", ["-X", "-q", "-r", zip, basename(app)], build);
    else exec("ditto", ["-c", "-k", "--norsrc", "--keepParent", app, zip]);
    const sha256 = fileHash(zip);
    const output = generated("releases", id);
    const packaged = join(output.dir, name);
    renameSync(zip, packaged);
    file(packaged + ".sha256", sha256 + "  " + basename(packaged) + "\n");
    const result = { zip: packaged, sha256, bytes: statSync(packaged).size };
    file(join(output.dir, "release.json"), JSON.stringify(result, null, 2) + "\n");
    output.finish();
    return result;
  }

  const result = prior ? JSON.parse(readFileSync(join(releases, prior, "release.json"), "utf8")) : archive();
  if (prior) result.zip = join(releases, prior, name);
  return { ...result, reused: !!prior };
}
