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
  BOARD_W,
  HIGHLIGHT_COLOR,
  INK_COLORS,
  InkAction,
  InkItem,
  InkState,
  MAX_BOARD_H,
  MathStatus,
  PenWidth,
  ShapeKind,
  boundsOf,
  newInkId,
} from "@/components/onenote/inkStore";
import { measurePenText } from "@/lib/penStrokes";

/** What a board exposes to the tools: a snapshot of the state, the current page, and dispatch. */
export interface BoardHandle {
  getState: () => InkState;
  getPage: () => number;
  dispatch: (action: InkAction) => void;
}

export interface ToolParameter {
  type: "string" | "number" | "boolean" | "integer" | "array";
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
  color: string;
  latex?: string;
  bounds: { left: number; top: number; right: number; bottom: number };
}

const COLORS = [...INK_COLORS.map((c) => c.value), HIGHLIGHT_COLOR];
const SHAPES: readonly ShapeKind[] = ["line", "rect", "ellipse"];
const WIDTHS: readonly PenWidth[] = [2, 4, 8];
const MATH_STATUSES: readonly MathStatus[] = ["start", "verified", "mismatch", "unverified"];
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
        y: coordinate("Top edge on endless scrolling sheet.", MAX_BOARD_H),
        size: { type: "number", description: "Font size, 16 to 64.", minimum: 16, maximum: 64 },
        bold: { type: "boolean", description: "Bold text." },
        color: { type: "string", description: "Colour.", enum: COLORS },
      },
      required: ["text", "x", "y"],
    },
  },
  {
    name: "write_note",
    description: "Write a multi-line handwritten note or explanation paragraph wrapped cleanly to maxWidth.",
    parameters: {
      type: "object",
      properties: {
        text: { type: "string", description: "The note text (up to 500 characters).", minLength: 1, maxLength: 500 },
        x: coordinate("Left edge, 0 to 1600.", BOARD_W),
        y: coordinate("Top edge on endless scrolling sheet.", MAX_BOARD_H),
        maxWidth: { type: "number", description: "Maximum note width before wrapping (200 to 1500).", minimum: 200, maximum: 1500 },
        size: { type: "number", description: "Font size, 16 to 48.", minimum: 16, maximum: 48 },
        bold: { type: "boolean", description: "Bold note." },
        color: { type: "string", description: "Colour.", enum: COLORS },
      },
      required: ["text", "x", "y"],
    },
  },
  {
    name: "write_math",
    description: "Write a structured LaTeX mathematical formula or equation on the current page at (x, y).",
    parameters: {
      type: "object",
      properties: {
        latex: { type: "string", description: "Valid LaTeX formula without $ signs.", minLength: 1, maxLength: 500 },
        x: coordinate("Left edge, 0 to 1600.", BOARD_W),
        y: coordinate("Top edge on endless scrolling sheet.", MAX_BOARD_H),
        size: { type: "number", description: "Base math size, 16 to 56.", minimum: 16, maximum: 56 },
        color: { type: "string", description: "Colour.", enum: COLORS },
        status: { type: "string", description: "Verification status badge.", enum: MATH_STATUSES },
      },
      required: ["latex", "x", "y"],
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
        y1: coordinate("Start y.", MAX_BOARD_H),
        x2: coordinate("End x.", BOARD_W),
        y2: coordinate("End y.", MAX_BOARD_H),
        color: { type: "string", description: "Colour.", enum: COLORS },
        width: { type: "integer", description: "Line thickness: 2, 4 or 8.", enum: WIDTHS.map(String) },
      },
      required: ["shape", "x1", "y1", "x2", "y2"],
    },
  },
  {
    name: "draw_arrow",
    description: "Draw an arrow from (x1, y1) to (x2, y2) with a clean arrowhead.",
    parameters: {
      type: "object",
      properties: {
        x1: coordinate("Start x.", BOARD_W),
        y1: coordinate("Start y.", MAX_BOARD_H),
        x2: coordinate("End x (arrowhead).", BOARD_W),
        y2: coordinate("End y (arrowhead).", MAX_BOARD_H),
        color: { type: "string", description: "Colour.", enum: COLORS },
        width: { type: "integer", description: "Line thickness: 2, 4 or 8.", enum: WIDTHS.map(String) },
        dashed: { type: "boolean", description: "Use a dashed line." },
      },
      required: ["x1", "y1", "x2", "y2"],
    },
  },
  {
    name: "draw_path",
    description: "Draw a multi-point curve, axis plot, bracket, or freeform vector stroke on the current page.",
    parameters: {
      type: "object",
      properties: {
        points: { type: "array", description: "Array of [x, y] pairs (2 to 200 points) in 0..1600 x 0..900." },
        color: { type: "string", description: "Colour.", enum: COLORS },
        width: { type: "integer", description: "Line thickness: 2, 4 or 8.", enum: WIDTHS.map(String) },
        dashed: { type: "boolean", description: "Dashed path." },
        arrowEnd: { type: "boolean", description: "Add an arrowhead at the final point." },
      },
      required: ["points"],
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
  const found = id
    ? onPage.find((i) => i.id === id)
    : onPage.find((i) => (i.kind === "text" && i.text === text) || (i.kind === "math" && i.latex === text));
  return found ?? fail(`No item on this page matches ${id ? `id "${id}"` : `text "${text}"`}. Call list_ink to see the items.`);
}

export function wrapNoteLines(raw: string, size: number, bold: boolean, maxWidth: number): string {
  const scale = bold ? 1.06 : 1.0;
  const budget = Math.max(120, maxWidth);
  const fits = (candidate: string) => measurePenText(candidate, size) * scale <= budget;
  const out: string[] = [];
  for (const para of raw.split("\n")) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      out.push("");
      continue;
    }
    let cur = "";
    for (const w of words) {
      const next = cur ? `${cur} ${w}` : w;
      if (cur && !fits(next)) {
        out.push(cur);
        cur = w;
      } else {
        cur = next;
      }
    }
    if (cur) out.push(cur);
  }
  return out.join("\n");
}

function hasBalancedBraces(latex: string): boolean {
  let depth = 0;
  for (let i = 0; i < latex.length; i++) {
    if (latex[i] === "\\" && (latex[i + 1] === "{" || latex[i + 1] === "}")) {
      i++;
      continue;
    }
    if (latex[i] === "{") depth++;
    else if (latex[i] === "}") {
      depth--;
      if (depth < 0) return false;
    }
  }
  return depth === 0;
}

function summarise(item: InkItem): ItemSummary {
  const label =
    item.kind === "text"
      ? item.text
      : item.kind === "math"
        ? item.latex
        : item.kind === "shape"
          ? item.shape
          : item.kind === "path"
            ? item.arrowEnd
              ? "arrow"
              : "path"
            : "freehand stroke";
  return {
    id: item.id,
    kind: item.kind,
    label,
    color: item.color,
    ...(item.kind === "math" ? { latex: item.latex } : {}),
    bounds: boundsOf(item),
  };
}

/** Ensure new text/math ink never overlaps existing text/math on the same page. */
function findClearY(items: InkItem[], page: number, candidate: InkItem): number {
  const cb = boundsOf(candidate);
  const candW = Math.max(40, cb.right - cb.left);
  const candH = Math.max(24, cb.bottom - cb.top);
  let cy = cb.top;
  const pageTextMath = items
    .filter((it) => it.page === page && (it.kind === "text" || it.kind === "math"))
    .map((it) => boundsOf(it))
    .sort((a, b) => a.top - b.top);
  for (const eb of pageTextMath) {
    const horizOverlap = Math.min(cb.left + candW, eb.right) > Math.max(cb.left, eb.left) - 10;
    if (horizOverlap && cy < eb.bottom + 8 && cy + candH > eb.top) {
      cy = Math.min(MAX_BOARD_H - 60, Math.round(eb.bottom + 10));
    }
  }
  return cy;
}

/** Run one tool call on a board. Unknown tools and bad arguments are reported, never thrown. */
export function runBoardTool(board: BoardHandle, name: string, args: Args): ToolResult {
  const state = board.getState();
  const page = board.getPage();

  const animateMsRaw = readNumber(args, "animateMs", 80, 30000, false);
  const animateMs = isResult(animateMsRaw) ? undefined : animateMsRaw;

  switch (name) {
    case "write_text": {
      const text = readString(args, "text", true);
      if (isResult(text)) return text;
      if (!text || text.length > 80) return fail(`"text" must be 1 to 80 characters.`);
      const x = readNumber(args, "x", 0, BOARD_W, true);
      if (isResult(x) || x === undefined) return isResult(x) ? x : fail('"x" is required.');
      const y = readNumber(args, "y", 0, MAX_BOARD_H, true);
      if (isResult(y) || y === undefined) return isResult(y) ? y : fail('"y" is required.');
      const size = readNumber(args, "size", 16, 64, false);
      if (isResult(size)) return size;
      const color = readEnum(args, "color", COLORS);
      if (isResult(color)) return color;
      const bold = args.bold;
      if (bold !== undefined && typeof bold !== "boolean") return fail('"bold" must be true or false.');
      const textBold = bold ?? state.textBold;
      let textSize = size ?? state.textSize;
      let targetX = x;
      let targetY = y;
      // If placed inside an existing small diagram box/ellipse on this page, fit & center cleanly inside it!
      const enclosingBox = state.items.find(
        (it) =>
          it.page === page &&
          it.kind === "shape" &&
          (it.shape === "rect" || it.shape === "ellipse") &&
          Math.abs(it.x2 - it.x1) <= 500 &&
          Math.abs(it.y2 - it.y1) <= 130 &&
          Math.min(it.x1, it.x2) - 18 <= x &&
          x <= Math.max(it.x1, it.x2) - 8 &&
          Math.min(it.y1, it.y2) - 14 <= y &&
          y <= Math.max(it.y1, it.y2) + 8
      );
      if (enclosingBox && enclosingBox.kind === "shape") {
        const bx0 = Math.min(enclosingBox.x1, enclosingBox.x2);
        const bx1 = Math.max(enclosingBox.x1, enclosingBox.x2);
        const by0 = Math.min(enclosingBox.y1, enclosingBox.y2);
        const by1 = Math.max(enclosingBox.y1, enclosingBox.y2);
        const pad = enclosingBox.shape === "ellipse" ? 32 : 20;
        const boxBudget = Math.max(80, bx1 - bx0 - pad);
        const rawW = measurePenText(text, textSize) * (textBold ? 1.06 : 1.0);
        if (rawW > boxBudget) {
          textSize = Math.max(16, Math.floor((textSize * boxBudget) / rawW));
        }
        const finalW = measurePenText(text, textSize) * (textBold ? 1.06 : 1.0);
        targetX = Math.round(bx0 + Math.max(8, (bx1 - bx0 - finalW) * 0.5));
        targetY = Math.round(by0 + Math.max(6, (by1 - by0 - textSize * 1.18) * 0.5));
      } else {
        const maxSpan = Math.max(140, BOARD_W - x - 32);
        const measuredW = measurePenText(text, textSize) * (textBold ? 1.06 : 1.0);
        if (measuredW > maxSpan) {
          textSize = Math.max(16, Math.round((textSize * maxSpan) / measuredW));
        }
      }
      const id = newInkId();
      const draftItem: InkItem = { id, page, kind: "text", x: targetX, y: targetY, text, size: textSize, bold: textBold, color: color ?? state.textColor, animateWrite: true, animateMs };
      const clearY = enclosingBox ? targetY : findClearY(state.items, page, draftItem);
      board.dispatch({
        type: "add",
        item: { ...draftItem, y: clearY },
      });
      return { ok: true, message: `Wrote "${text}" on page ${page + 1}.`, id };
    }

    case "write_note": {
      const text = readString(args, "text", true);
      if (isResult(text)) return text;
      if (!text || text.length > 500) return fail(`"text" must be 1 to 500 characters.`);
      const x = readNumber(args, "x", 0, BOARD_W, true);
      if (isResult(x) || x === undefined) return isResult(x) ? x : fail('"x" is required.');
      const y = readNumber(args, "y", 0, MAX_BOARD_H, true);
      if (isResult(y) || y === undefined) return isResult(y) ? y : fail('"y" is required.');
      const size = readNumber(args, "size", 16, 48, false);
      if (isResult(size)) return size;
      const maxWidth = readNumber(args, "maxWidth", 200, 1500, false);
      if (isResult(maxWidth)) return maxWidth;
      const color = readEnum(args, "color", COLORS);
      if (isResult(color)) return color;
      const bold = args.bold;
      if (bold !== undefined && typeof bold !== "boolean") return fail('"bold" must be true or false.');
      const noteSize = size ?? 24;
      const noteBold = bold ?? false;
      const availWidth = Math.min(maxWidth ?? 680, Math.max(180, BOARD_W - x - 36));
      const wrapped = wrapNoteLines(text, noteSize, noteBold, availWidth);
      const id = newInkId();
      const draftItem: InkItem = { id, page, kind: "text", x, y, text: wrapped, size: noteSize, bold: noteBold, color: color ?? state.textColor, animateWrite: true, animateMs };
      const clearY = findClearY(state.items, page, draftItem);
      board.dispatch({
        type: "add",
        item: { ...draftItem, y: clearY },
      });
      return { ok: true, message: `Wrote note on page ${page + 1}.`, id };
    }

    case "write_math": {
      const rawLatex = readString(args, "latex", true);
      if (isResult(rawLatex)) return rawLatex;
      const latex = (rawLatex ?? "").trim().replace(/^\$+|\$+$/g, "");
      if (!latex || latex.length > 500) return fail(`"latex" must be 1 to 500 characters.`);
      if (!hasBalancedBraces(latex)) return fail(`"latex" has unbalanced curly braces.`);
      const x = readNumber(args, "x", 0, BOARD_W, true);
      if (isResult(x) || x === undefined) return isResult(x) ? x : fail('"x" is required.');
      const y = readNumber(args, "y", 0, MAX_BOARD_H, true);
      if (isResult(y) || y === undefined) return isResult(y) ? y : fail('"y" is required.');
      const size = readNumber(args, "size", 16, 56, false);
      if (isResult(size)) return size;
      const color = readEnum(args, "color", COLORS);
      if (isResult(color)) return color;
      const status = readEnum(args, "status", MATH_STATUSES);
      if (isResult(status)) return status;
      const id = newInkId();
      const draftItem: InkItem = { id, page, kind: "math", x, y, latex, size: size ?? 28, color: color ?? state.textColor, status, animateWrite: true, animateMs };
      const clearY = findClearY(state.items, page, draftItem);
      board.dispatch({
        type: "add",
        item: { ...draftItem, y: clearY },
      });
      return { ok: true, message: `Wrote formula on page ${page + 1}.`, id };
    }

    case "draw_shape": {
      const shape = readEnum(args, "shape", SHAPES);
      if (isResult(shape) || shape === undefined) return isResult(shape) ? shape : fail('"shape" is required.');
      const x1 = readNumber(args, "x1", 0, BOARD_W, true);
      const y1 = readNumber(args, "y1", 0, MAX_BOARD_H, true);
      const x2 = readNumber(args, "x2", 0, BOARD_W, true);
      const y2 = readNumber(args, "y2", 0, MAX_BOARD_H, true);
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
          animateWrite: true,
          animateMs,
        },
      });
      return { ok: true, message: `Drew a ${shape} on page ${page + 1}.`, id };
    }

    case "draw_arrow": {
      const x1 = readNumber(args, "x1", 0, BOARD_W, true);
      const y1 = readNumber(args, "y1", 0, MAX_BOARD_H, true);
      const x2 = readNumber(args, "x2", 0, BOARD_W, true);
      const y2 = readNumber(args, "y2", 0, MAX_BOARD_H, true);
      for (const v of [x1, y1, x2, y2]) if (isResult(v)) return v;
      const color = readEnum(args, "color", COLORS);
      if (isResult(color)) return color;
      const width = readEnum(args, "width", WIDTHS.map(String) as string[]);
      if (isResult(width)) return width;
      const dashed = args.dashed;
      if (dashed !== undefined && typeof dashed !== "boolean") return fail('"dashed" must be true or false.');
      const id = newInkId();
      board.dispatch({
        type: "add",
        item: {
          id,
          page,
          kind: "path",
          points: [
            [x1 as number, y1 as number],
            [x2 as number, y2 as number],
          ],
          color: color ?? state.penColor,
          width: width ? (Number(width) as PenWidth) : state.penWidth,
          dashed: dashed ?? false,
          arrowEnd: true,
          animateWrite: true,
          animateMs,
        },
      });
      return { ok: true, message: `Drew an arrow on page ${page + 1}.`, id };
    }

    case "draw_path": {
      const rawPoints = args.points;
      if (!Array.isArray(rawPoints) || rawPoints.length < 2 || rawPoints.length > 200) {
        return fail('"points" must be an array of 2 to 200 [x, y] coordinate pairs.');
      }
      const points: [number, number][] = [];
      for (const pt of rawPoints) {
        if (
          !Array.isArray(pt) ||
          pt.length < 2 ||
          typeof pt[0] !== "number" ||
          typeof pt[1] !== "number" ||
          !Number.isFinite(pt[0]) ||
          !Number.isFinite(pt[1])
        ) {
          return fail("Every point in 'points' must be [x, y] finite numbers.");
        }
        points.push([Math.max(0, Math.min(BOARD_W, pt[0])), Math.max(0, Math.min(MAX_BOARD_H, pt[1]))]);
      }
      const color = readEnum(args, "color", COLORS);
      if (isResult(color)) return color;
      const width = readEnum(args, "width", WIDTHS.map(String) as string[]);
      if (isResult(width)) return width;
      const dashed = args.dashed;
      if (dashed !== undefined && typeof dashed !== "boolean") return fail('"dashed" must be true or false.');
      const arrowEnd = args.arrowEnd;
      if (arrowEnd !== undefined && typeof arrowEnd !== "boolean") return fail('"arrowEnd" must be true or false.');
      const id = newInkId();
      board.dispatch({
        type: "add",
        item: {
          id,
          page,
          kind: "path",
          points,
          color: color ?? state.penColor,
          width: width ? (Number(width) as PenWidth) : state.penWidth,
          dashed: dashed ?? false,
          arrowEnd: arrowEnd ?? false,
          animateWrite: true,
          animateMs,
        },
      });
      return { ok: true, message: `Drew a path on page ${page + 1}.`, id };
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
      const dy = readNumber(args, "dy", -MAX_BOARD_H, MAX_BOARD_H, true);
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
      if (target.kind === "text" || target.kind === "math") {
        if (width !== undefined) return fail("Text and math have no stroke thickness. Use size instead.");
        board.dispatch({ type: "restyleItem", id: target.id, scope: "text", patch: { color: color ?? undefined, size: size ?? undefined, bold: bold ?? undefined } });
      } else {
        if (size !== undefined || bold !== undefined) return fail("Only text/math have a size or bold. Use width for strokes, paths and shapes.");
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

    case "complete_animations":
      board.dispatch({ type: "completeAnimations" });
      return { ok: true, message: "Completed pending ink animations." };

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
