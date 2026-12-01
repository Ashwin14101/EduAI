/**
 * Board tools: the whiteboard's operations, exposed as named tools with JSON schemas, so an agent
 * can write, draw, select, move, restyle, delete and undo on the board.
 *
 * Each call is checked before anything changes. Coordinates are board units (0-1600 across, 0-900
 * down). Items are found by id, or by their text on the current page. Every change goes through the
 * reducer by id (moveItem, restyleItem, deleteItem, add), so a quick sequence of calls never works
 * from a stale copy of the board.
 */

import {
  BOARD_H,
  BOARD_W,
  HIGHLIGHT_COLOR,
  INK_COLORS,
  InkAction,
  InkItem,
  InkState,
  PenWidth,
  ShapeKind,
  boundsOf,
  newInkId,
} from "@/components/onenote/inkStore";

/** What a board exposes to the tools: a snapshot of the state, the current page, and dispatch. */
export interface BoardHandle {
  getState: () => InkState;
  getPage: () => number;
  dispatch: (action: InkAction) => void;
}

export interface ToolParameter {
  type: "string" | "number" | "boolean" | "integer";
  description: string;
  enum?: readonly string[];
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
}

export interface ToolSchema {
  name: string;
  description: string;
  parameters: { type: "object"; properties: Record<string, ToolParameter>; required: string[] };
}

export interface ToolResult {
  ok: boolean;
  message: string;
  id?: string;
  items?: ItemSummary[];
}

export interface ItemSummary {
  id: string;
  kind: InkItem["kind"];
  label: string;
  bounds: { left: number; top: number; right: number; bottom: number };
}

const COLORS = [...INK_COLORS.map((c) => c.value), HIGHLIGHT_COLOR];
const SHAPES: readonly ShapeKind[] = ["line", "rect", "ellipse"];
const WIDTHS: readonly PenWidth[] = [2, 4, 8];
const TARGET = "Pick the item by id (from list_ink) or by its exact text.";

const coordinate = (description: string, max: number): ToolParameter => ({ type: "number", description, minimum: 0, maximum: max });

export const BOARD_TOOLS: ToolSchema[] = [
  {
    name: "write_text",
    description: "Write a line of text on the current page at (x, y), in the board's handwriting font.",
    parameters: {
      type: "object",
      properties: {
        text: { type: "string", description: "The text to write.", minLength: 1, maxLength: 80 },
        x: coordinate("Left edge, 0 to 1600.", BOARD_W),
        y: coordinate("Top edge, 0 to 900.", BOARD_H),
        size: { type: "number", description: "Font size, 16 to 64.", minimum: 16, maximum: 64 },
        bold: { type: "boolean", description: "Bold text." },
        color: { type: "string", description: "Colour.", enum: COLORS },
      },
      required: ["text", "x", "y"],
    },
  },
  {
    name: "draw_shape",
    description: "Draw a line, rectangle or ellipse on the current page, from (x1, y1) to (x2, y2).",
    parameters: {
      type: "object",
      properties: {
        shape: { type: "string", description: "Which shape.", enum: SHAPES },
        x1: coordinate("Start x.", BOARD_W),
        y1: coordinate("Start y.", BOARD_H),
        x2: coordinate("End x.", BOARD_W),
        y2: coordinate("End y.", BOARD_H),
        color: { type: "string", description: "Colour.", enum: COLORS },
        width: { type: "integer", description: "Line thickness: 2, 4 or 8.", enum: WIDTHS.map(String) },
      },
      required: ["shape", "x1", "y1", "x2", "y2"],
    },
  },
  {
    name: "list_ink",
    description: "List the ink and text on the current page, with ids, kinds and bounds, so other tools can refer to them.",
    parameters: { type: "object", properties: {}, required: [] },
  },
  {
    name: "select_ink",
    description: `Select one item on the current page. ${TARGET}`,
    parameters: {
      type: "object",
      properties: { id: { type: "string", description: "The item id." }, text: { type: "string", description: "Exact text of a text item." } },
      required: [],
    },
  },
  {
    name: "move_ink",
    description: `Move one item on the current page by (dx, dy) board units. ${TARGET}`,
    parameters: {
      type: "object",
      properties: {
        id: { type: "string", description: "The item id." },
        text: { type: "string", description: "Exact text of a text item." },
        dx: { type: "number", description: "Move right by this many units (negative moves left).", minimum: -1600, maximum: 1600 },
        dy: { type: "number", description: "Move down by this many units (negative moves up).", minimum: -900, maximum: 900 },
      },
      required: ["dx", "dy"],
    },
  },
  {
    name: "restyle_ink",
    description: `Change the colour of one item; change the thickness of a stroke or shape; or change the size and boldness of text. ${TARGET}`,
    parameters: {
      type: "object",
      properties: {
        id: { type: "string", description: "The item id." },
        text: { type: "string", description: "Exact text of a text item." },
        color: { type: "string", description: "Colour.", enum: COLORS },
        width: { type: "integer", description: "Thickness for strokes and shapes: 2, 4 or 8.", enum: WIDTHS.map(String) },
        size: { type: "number", description: "Font size for text, 16 to 64.", minimum: 16, maximum: 64 },
        bold: { type: "boolean", description: "Bold for text." },
      },
      required: [],
    },
  },
  {
    name: "delete_ink",
    description: `Delete one item on the current page. ${TARGET}`,
    parameters: {
      type: "object",
      properties: { id: { type: "string", description: "The item id." }, text: { type: "string", description: "Exact text of a text item." } },
      required: [],
    },
  },
  {
    name: "clear_page",
    description: "Remove all the ink and text on the current page. This can be undone.",
    parameters: { type: "object", properties: {}, required: [] },
  },
  {
    name: "undo",
    description: "Undo the last change to the board.",
    parameters: { type: "object", properties: {}, required: [] },
  },
  {
    name: "redo",
    description: "Redo the last undone change.",
    parameters: { type: "object", properties: {}, required: [] },
  },
];

type Args = Record<string, unknown>;

function fail(message: string): ToolResult {
  return { ok: false, message };
}

/** Read a number argument, checking it is present (when required) and inside the range. */
function readNumber(args: Args, key: string, min: number, max: number, required: boolean): number | ToolResult | undefined {
  const value = args[key];
  if (value === undefined) return required ? fail(`"${key}" is required.`) : undefined;
  if (typeof value !== "number" || !Number.isFinite(value)) return fail(`"${key}" must be a number.`);
  if (value < min || value > max) return fail(`"${key}" must be between ${min} and ${max}.`);
  return value;
}

function readString(args: Args, key: string, required: boolean): string | ToolResult | undefined {
  const value = args[key];
  if (value === undefined) return required ? fail(`"${key}" is required.`) : undefined;
  if (typeof value !== "string") return fail(`"${key}" must be text.`);
  return value;
}

function readEnum<T extends string | number>(args: Args, key: string, allowed: readonly T[]): T | ToolResult | undefined {
  const value = args[key];
  if (value === undefined) return undefined;
  const match = allowed.find((a) => String(a) === String(value));
  if (match === undefined) return fail(`"${key}" must be one of: ${allowed.join(", ")}.`);
  return match;
}

function isResult(value: unknown): value is ToolResult {
  return typeof value === "object" && value !== null && "ok" in value && "message" in value;
}

/** The item on this page that the call refers to, by id or by exact text. */
function findTarget(state: InkState, page: number, args: Args): InkItem | ToolResult {
  const id = readString(args, "id", false);
  if (isResult(id)) return id;
  const text = readString(args, "text", false);
  if (isResult(text)) return text;
  if (!id && !text) return fail(`Say which item: give "id" or "text". ${TARGET}`);
  const onPage = state.items.filter((i) => i.page === page);
  const found = id ? onPage.find((i) => i.id === id) : onPage.find((i) => i.kind === "text" && i.text === text);
  return found ?? fail(`No item on this page matches ${id ? `id "${id}"` : `text "${text}"`}. Call list_ink to see the items.`);
}

function summarise(item: InkItem): ItemSummary {
  const label = item.kind === "text" ? item.text : item.kind === "shape" ? item.shape : "freehand stroke";
  return { id: item.id, kind: item.kind, label, bounds: boundsOf(item) };
}

/** Run one tool call on a board. Unknown tools and bad arguments are reported, never thrown. */
export function runBoardTool(board: BoardHandle, name: string, args: Args): ToolResult {
  const state = board.getState();
  const page = board.getPage();

  switch (name) {
    case "write_text": {
      const text = readString(args, "text", true);
      if (isResult(text)) return text;
      if (!text || text.length > 80) return fail(`"text" must be 1 to 80 characters.`);
      const x = readNumber(args, "x", 0, BOARD_W, true);
      if (isResult(x) || x === undefined) return isResult(x) ? x : fail('"x" is required.');
      const y = readNumber(args, "y", 0, BOARD_H, true);
      if (isResult(y) || y === undefined) return isResult(y) ? y : fail('"y" is required.');
      const size = readNumber(args, "size", 16, 64, false);
      if (isResult(size)) return size;
      const color = readEnum(args, "color", COLORS);
      if (isResult(color)) return color;
      const bold = args.bold;
      if (bold !== undefined && typeof bold !== "boolean") return fail('"bold" must be true or false.');
      const id = newInkId();
      board.dispatch({
        type: "add",
        item: { id, page, kind: "text", x, y, text, size: size ?? state.textSize, bold: bold ?? state.textBold, color: color ?? state.textColor },
      });
      return { ok: true, message: `Wrote "${text}" on page ${page + 1}.`, id };
    }

    case "draw_shape": {
      const shape = readEnum(args, "shape", SHAPES);
      if (isResult(shape) || shape === undefined) return isResult(shape) ? shape : fail('"shape" is required.');
      const x1 = readNumber(args, "x1", 0, BOARD_W, true);
      const y1 = readNumber(args, "y1", 0, BOARD_H, true);
      const x2 = readNumber(args, "x2", 0, BOARD_W, true);
      const y2 = readNumber(args, "y2", 0, BOARD_H, true);
      for (const v of [x1, y1, x2, y2]) if (isResult(v)) return v;
      const color = readEnum(args, "color", COLORS);
      if (isResult(color)) return color;
      const width = readEnum(args, "width", WIDTHS.map(String) as string[]);
      if (isResult(width)) return width;
      const id = newInkId();
      board.dispatch({
        type: "add",
        item: {
          id,
          page,
          kind: "shape",
          shape,
          x1: x1 as number,
          y1: y1 as number,
          x2: x2 as number,
          y2: y2 as number,
          color: color ?? state.penColor,
          width: width ? (Number(width) as PenWidth) : state.penWidth,
        },
      });
      return { ok: true, message: `Drew a ${shape} on page ${page + 1}.`, id };
    }

    case "list_ink": {
      const items = state.items.filter((i) => i.page === page).map(summarise);
      return { ok: true, message: `${items.length} item(s) on page ${page + 1}.`, items };
    }

    case "select_ink": {
      const target = findTarget(state, page, args);
      if (isResult(target)) return target;
      board.dispatch({ type: "select", id: target.id });
      return { ok: true, message: `Selected ${summarise(target).label}.`, id: target.id };
    }

    case "move_ink": {
      const dx = readNumber(args, "dx", -1600, 1600, true);
      const dy = readNumber(args, "dy", -900, 900, true);
      if (isResult(dx) || dx === undefined) return isResult(dx) ? dx : fail('"dx" is required.');
      if (isResult(dy) || dy === undefined) return isResult(dy) ? dy : fail('"dy" is required.');
      const target = findTarget(state, page, args);
      if (isResult(target)) return target;
      board.dispatch({ type: "moveItem", id: target.id, dx, dy });
      return { ok: true, message: `Moved ${summarise(target).label} by (${dx}, ${dy}).`, id: target.id };
    }

    case "restyle_ink": {
      const target = findTarget(state, page, args);
      if (isResult(target)) return target;
      const color = readEnum(args, "color", COLORS);
      if (isResult(color)) return color;
      const width = readEnum(args, "width", WIDTHS.map(String) as string[]);
      if (isResult(width)) return width;
      const size = readNumber(args, "size", 16, 64, false);
      if (isResult(size)) return size;
      const bold = args.bold;
      if (bold !== undefined && typeof bold !== "boolean") return fail('"bold" must be true or false.');
      if (target.kind === "text") {
        if (width !== undefined) return fail("Text has no thickness. Use size or bold instead.");
        board.dispatch({ type: "restyleItem", id: target.id, scope: "text", patch: { color: color ?? undefined, size: size ?? undefined, bold: bold ?? undefined } });
      } else {
        if (size !== undefined || bold !== undefined) return fail("Only text has a size or bold. Use width for strokes and shapes.");
        board.dispatch({ type: "restyleItem", id: target.id, scope: "pen", patch: { color: color ?? undefined, width: width ? (Number(width) as PenWidth) : undefined } });
      }
      return { ok: true, message: `Restyled ${summarise(target).label}.`, id: target.id };
    }

    case "delete_ink": {
      const target = findTarget(state, page, args);
      if (isResult(target)) return target;
      board.dispatch({ type: "deleteItem", id: target.id });
      return { ok: true, message: `Deleted ${summarise(target).label}.`, id: target.id };
    }

    case "clear_page":
      board.dispatch({ type: "clearPage", page });
      return { ok: true, message: `Cleared page ${page + 1}.` };

    case "undo":
      if (state.past.length === 0) return fail("Nothing to undo.");
      board.dispatch({ type: "undo" });
      return { ok: true, message: "Undid the last change." };

    case "redo":
      if (state.future.length === 0) return fail("Nothing to redo.");
      board.dispatch({ type: "redo" });
      return { ok: true, message: "Redid the last change." };

    default:
      return fail(`Unknown tool "${name}". Available: ${BOARD_TOOLS.map((t) => t.name).join(", ")}.`);
  }
}
