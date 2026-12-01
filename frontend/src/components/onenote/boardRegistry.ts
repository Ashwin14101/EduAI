/**
 * The board registry: which board is open, and how an agent reaches its tools.
 *
 * A board registers itself while it is mounted. The agent (or a test) then calls the tools through
 * one bridge: `window.eduBoard.run("write_text", {...})`. `window.eduBoard.tools` lists the tools and
 * their JSON schemas. A call with no board open returns a clear error instead of throwing.
 */

import { BOARD_TOOLS, BoardHandle, ToolResult, ToolSchema, runBoardTool } from "@/components/onenote/boardTools";

export interface EduBoardBridge {
  tools: ToolSchema[];
  run: (name: string, args?: Record<string, unknown>) => ToolResult;
}

declare global {
  interface Window {
    eduBoard?: EduBoardBridge;
  }
}

let active: BoardHandle | null = null;

/** Make `board` the target of tool calls, or clear it with null. */
export function setActiveBoard(board: BoardHandle | null): void {
  active = board;
}

/** Run a tool on the open board. */
export function runActiveBoardTool(name: string, args: Record<string, unknown> = {}): ToolResult {
  if (!active) return { ok: false, message: "No board is open, so there is nothing to draw on." };
  return runBoardTool(active, name, args);
}

/** Publish the bridge on `window` once, so an agent or a test can reach the open board. */
export function installBoardBridge(): void {
  if (typeof window === "undefined") return;
  window.eduBoard = { tools: BOARD_TOOLS, run: runActiveBoardTool };
}
