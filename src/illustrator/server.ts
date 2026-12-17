// Compatibility entry for the original desktop bundle and its account relay.
// The chat-only entry never imports this module.
import { isAbsolute } from "node:path";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { illustratorServer } from "./mcp.js";

const studio =
  process.argv[2] === "--panel" &&
  !!process.versions.electron &&
  process.argv.length === 4 &&
  isAbsolute(process.argv[3]!);
const subscription =
  process.argv[2] === "--subscription" && process.argv.length === 4
    ? (await import("../subscription/exchange.js")).externalHost.parse(process.argv[3])
    : undefined;
if (process.argv.length !== 2 && !studio && !subscription) throw Error("지원하지 않는 실행 모드입니다.");
const mcp = illustratorServer(studio ? process.argv[3] : undefined);
if (subscription) (await import("../subscription/tools.js")).addSubscriptionTools(mcp, subscription);
await mcp.connect(new StdioServerTransport());
