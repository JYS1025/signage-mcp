import { readFileSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { Script, runInNewContext } from "node:vm";
import ts from "typescript";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { ALLOWED_OPS, loadScriptLibrary } from "#mcp/illustrator/bridge/script-builder.js";

const root = resolve("vendor/Illustrator-MCP");
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
const read = (file) => readFileSync(join(root, file), "utf8");
const files = git("ls-files", "-z").split("\0").filter(Boolean);
const manifest = {};
for (const file of files) {
  const bytes = readFileSync(join(root, file)),
    source = bytes.toString("utf8");
  let entry = { bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
  if (/\.(tsx?|m?js|jsx|ps1|sh|applescript)$/.test(file)) {
    entry.lines = source.split(/\r?\n/).length - Number(source.endsWith("\n"));
    if (file.endsWith(".jsx")) {
      new Script(source, { filename: file });
      entry.operations = [...source.matchAll(/MCP\.ops\.(\w+)\s*=\s*function/g)].map((m) => m[1]);
    } else if (/\.(ts|m?js)$/.test(file)) {
      const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest);
      entry.parseErrors = ast.parseDiagnostics.length;
      entry.definitions = ast.statements
        .filter((s) => ts.isClassDeclaration(s) || ts.isFunctionDeclaration(s))
        .map((s) => s.name?.text);
      entry.imports = ast.statements.filter((s) => ts.isImportDeclaration(s)).map((s) => s.moduleSpecifier.text);
    }
    const sideEffects =
      /(?:\.close\(|\.save(?:As)?\(|close_all_documents|save_all_documents|close_document|app\.quit\(|\.remove\(|\.executeMenuCommand\(|\.set\w*Preference\(|execFile\(|spawn\(|\brmSync\(|Remove-Item |\brm -|writeFileSync\()/;
    entry.reviewLines = source.split(/\r?\n/).flatMap((s, i) => (sideEffects.test(s) ? [i + 1] : []));
  }
  manifest[file] = entry;
}
const vm = {};
runInNewContext(loadScriptLibrary(), vm, { timeout: 2000 });
const ops = Object.keys(vm.MCP.ops);
const documented = [...read("docs/TOOLS.md").matchAll(/^## .(\w+).$/gm)].map((m) => m[1]);
const missing = (a, b) => [...a].filter((x) => !new Set(b).has(x));
mkdirSync(".work", { recursive: true });
const dir = mkdtempSync(resolve(".work/audit-"));
const client = new Client({ name: "signage-audit", version: "0.1.0" });
try {
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [resolve(".work/mcp/dist/index.js")],
      cwd: dir,
      env: {
        ILLUSTRATOR_ADAPTER: "mock",
        ILLUSTRATOR_AUTO_LAUNCH: "false",
        MCP_TRANSPORT: "stdio",
        ALLOWED_PATHS: dir,
        ILLUSTRATOR_MCP_ENV_FILE: join(dir, "disabled"),
        LOG_LEVEL: "error",
        LOG_DIR: dir,
      },
    })
  );
  const tools = (await client.listTools()).tools;
  const names = tools.map((t) => t.name);
  const resources = (await client.listResources()).resources.map((r) => r.uri);
  const resourceTemplates = (await client.listResourceTemplates()).resourceTemplates.map((r) => r.uriTemplate);
  const prompts = (await client.listPrompts()).prompts.map((p) => p.name);
  const list = await client.callTool({ name: "list_templates", arguments: {} });
  const tpl = JSON.parse(list.content[0].text).data;
  const summary = {
    sha: git("rev-parse", "HEAD"),
    tag: git("describe", "--tags", "--exact-match"),
    server: client.getServerVersion(),
    files: files.length,
    tsFiles: files.filter((f) => /^src\/.*\.ts$/.test(f)).length,
    jsxFiles: files.filter((f) => f.endsWith(".jsx")).length,
    parseErrors: Object.values(manifest).reduce((n, f) => n + (f.parseErrors || 0), 0),
    tools: names.length,
    reportedByToolsMd: documented.length,
    resources: resources.length,
    resourceTemplates: resourceTemplates.length,
    prompts: prompts.length,
    background: tools.filter((t) => t.inputSchema.properties?.background?.type === "boolean").length,
    templates: tpl.templates.length,
    styles: tpl.styles.length,
    ops: ops.length,
    allowlist: ALLOWED_OPS.size,
    docsOnly: missing(documented, names),
    undocumented: missing(names, documented),
    unimplemented: missing(ALLOWED_OPS, ops),
    unlisted: missing(ops, ALLOWED_OPS),
  };
  console.log(JSON.stringify({ summary, tools: names, resources, resourceTemplates, prompts, manifest }, null, 2));
} finally {
  await client.close();
  rmSync(dir, { recursive: true, force: true });
}
