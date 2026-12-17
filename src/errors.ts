// Only controlled, human-readable messages may cross the MCP or legacy IPC boundary.
export class DeskError extends Error {
  constructor(
    message: string,
    readonly action?: "usage" | "connect",
    // Restricted, memory-only diagnostics. Never sent to the renderer or logs.
    readonly diagnostic?: {
      status: number;
      shape: "error" | "detail" | "other" | "stream";
      code?: string;
      param?: string;
      requestId?: string;
    }
  ) {
    super(message);
  }
}
export const unreadable = () => new DeskError("응답을 확인할 수 없어요. 현재 시안은 그대로 두었습니다.");
