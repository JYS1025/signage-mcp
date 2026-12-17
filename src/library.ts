import { parse } from "acorn";
import { ALLOWED_OPS, loadScriptLibrary } from "#mcp/illustrator/bridge/script-builder.js";

// Select whole, unmodified declarations from the pinned ES3 library. Only this subset of
// MCP.ops can be dispatched. Optional element types in buildElement are disallowed in Sign.guards.
export const proofOps = [
  "execute_plan",
  "draw_rectangle",
  "draw_pen_path",
  "add_text",
  "preflight_document",
  "save_document_as",
  "export_png",
] as const;

export function proofLibrary(
  extension: string,
  operations: readonly (typeof proofOps)[number][] = proofOps,
  dispatcher = true
) {
  const code = loadScriptLibrary();
  const parts = parse(code, { ecmaVersion: 3 }).body.map((node) => {
    const source = code.slice(node.start, node.end);
    if (node.type === "VariableDeclaration" && source === "var MCP = MCP || {};") return { key: "MCP", source };
    if (node.type !== "ExpressionStatement" || node.expression.type !== "AssignmentExpression")
      throw Error("지원하지 않는 JSX 선언");
    const lhs = node.expression.left;
    const key = code.slice(lhs.start, lhs.end);
    if (!/^MCP\.(?:ops\.)?\w+$/.test(key)) throw Error("JSX 라이브러리 구성이 변경되었습니다.");
    return { key, source };
  });
  const keep = new Set<string>(["MCP", "MCP.ops", "MCP.warnings", "MCP.stringify"]);
  if (dispatcher) keep.add("MCP.main");
  for (const op of operations) {
    if (!ALLOWED_OPS.has(op) || parts.filter((p) => p.key === "MCP.ops." + op).length !== 1)
      throw Error("필수 JSX 작업이 없거나 중복되었습니다. " + op);
    keep.add("MCP.ops." + op);
  }
  function helpers(source: string) {
    for (const key of source.match(/MCP\.\w+/g) ?? []) keep.add(key);
  }
  helpers(extension);
  for (;;) {
    const count = keep.size;
    for (const p of parts) if (keep.has(p.key)) helpers(p.source);
    if (count === keep.size) break;
  }
  return parts
    .filter((p) => keep.has(p.key))
    .map((p) => p.source)
    .join("\n");
}
