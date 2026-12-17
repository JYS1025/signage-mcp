import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { join } from "node:path";
import { z } from "zod";
import { DeskError } from "../errors.js";
import { names, serverId, type Tool } from "./session.js";

const answer = z.array(z.object({ type: z.literal("text"), text: z.string().max(24 * 1024 ** 2) })).length(1);
export class PanelClient {
  private client?: Client;
  private busy = false;
  constructor(
    private base: string,
    private root: string
  ) {}
  private async open() {
    if (this.client) return this.client;
    const host = new Client({ name: "signage-companion", version: serverId.version });
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [join(this.base, "dist/src/illustrator/server.js"), "--panel", this.root],
      cwd: this.base,
      env: { ELECTRON_RUN_AS_NODE: "1", LOG_LEVEL: "error", ILLUSTRATOR_AUTO_LAUNCH: "false" },
      stderr: "ignore",
    });
    try {
      await host.connect(transport);
      const v = host.getServerVersion(),
        tools = (await host.listTools()).tools.map((t) => t.name);
      if (
        v?.name !== serverId.name ||
        v.version !== serverId.version ||
        tools.length !== names.length ||
        names.some((n) => !tools.includes(n))
      )
        throw Error();
      this.client = host;
      return host;
    } catch {
      await host.close().catch(() => {});
      throw new DeskError("내장 Illustrator 연결 도구를 시작하지 못했습니다. 앱 패키지를 확인해 주세요.");
    }
  }
  async close() {
    const client = this.client;
    this.client = undefined;
    if (client) await client.close().catch(() => {});
  }
  async call(name: Tool, args: Record<string, unknown> = {}) {
    if (this.busy || !names.includes(name)) throw new DeskError("진행 중인 작업을 먼저 마쳐 주세요.");
    this.busy = true;
    try {
      const client = await this.open();
      const response = await client.callTool({ name, arguments: args }, undefined, { timeout: 170000 });
      const message = answer.parse(response.content)[0]!.text;
      if (response.isError)
        throw new DeskError(
          /^[가-힣]/.test(message) && message.length < 400 ? message : "선택 항목과 입력값을 확인해 주세요."
        );
      return z.record(z.unknown()).parse(JSON.parse(message));
    } catch (err) {
      if (err instanceof DeskError) throw err;
      await this.close();
      throw new DeskError(
        "Illustrator의 응답을 확인할 수 없어요. 작업을 다시 보내기 전에 열린 문서와 결과 폴더를 확인해 주세요."
      );
    } finally {
      this.busy = false;
    }
  }
}
