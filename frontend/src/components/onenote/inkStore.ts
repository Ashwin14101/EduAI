/**
 * Ink state for the OneNote-style board: pen, highlighter, eraser, shapes, typed notes and selection.
 *
 * Everything here is pure (no DOM), so the reducer can be reasoned about on its own. Each item
 * belongs to one page (a lesson step), so every page has its own ink. Every finished action is one
 * undo step. A drag with the eraser or a move is one step too: the board commits it with a single
 * "replaceItems" when the pointer is released.
 *
 * Coordinates are in the board's 1600 x 900 space, so ink stays in place when the window resizes.
 */

import { estimateMeasure, layoutLatex } from "@/lib/handMath";
import { measurePenText } from "@/lib/penStrokes";

export const BOARD_W = 1600;
export const BOARD_H = 900;
export const MAX_BOARD_H = 24000;

export type InkTool = "select" | "pen" | "highlighter" | "eraser" | "text" | "math" | "line" | "rect" | "ellipse";
export type PenWidth = 2 | 4 | 8;
/** One size control for both pen and text: 0 = small, 1 = medium, 2 = large. */
export type SizeLevel = 0 | 1 | 2;
export const SIZE_PEN_WIDTHS: readonly PenWidth[] = [2, 4, 8];
export const SIZE_TEXT: readonly number[] = [20, 28, 40];
export type ShapeKind = "line" | "rect" | "ellipse";
export type MathStatus = "start" | "verified" | "mismatch" | "unverified";

export const INK_COLORS = [
  { name: "Graphite", value: "#3d3d3d" }, // the default: the same dark grey as a hand-written note
  { name: "Blue", value: "#1e3a8a" },
  { name: "Black", value: "#0f172a" },
  { name: "Red", value: "#b91c1c" },
  { name: "Green", value: "#15803d" },
] as const;

export const PEN_WIDTHS: readonly PenWidth[] = [2, 4, 8];
export const HIGHLIGHT_COLOR = "#facc15";
export const HIGHLIGHT_WIDTH = 22;
export const TEXT_SIZE_MIN = 16;
export const TEXT_SIZE_MAX = 64;
export const TEXT_SIZE_STEP = 4;
export const HISTORY_LIMIT = 100;

interface InkBase {
  id: string;
  page: number;
  color: string;
  animateWrite?: boolean;
  animateMs?: number;
}

export interface InkStroke extends InkBase {
  kind: "stroke";
  points: [number, number][];
  width: number;
  highlight: boolean;
}

export interface InkShape extends InkBase {
  kind: "shape";
  shape: ShapeKind;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
}

export interface InkText extends InkBase {
  kind: "text";
  x: number;
  y: number;
  text: string;
  size: number;
  bold: boolean;
}

export interface InkPath extends InkBase {
  kind: "path";
  points: [number, number][];
  width: number;
  dashed?: boolean;
  arrowEnd?: boolean;
}

export interface InkMath extends InkBase {
  kind: "math";
  x: number;
  y: number;
  latex: string;
  size: number;
  status?: MathStatus;
}

export type InkItem = InkStroke | InkShape | InkText | InkPath | InkMath;

export interface InkState {
  tool: InkTool;
  penColor: string;
  penWidth: PenWidth;
  textSize: number;
  textBold: boolean;
  textColor: string;
  items: InkItem[];
  selectedId: string | null;
  past: InkItem[][];
  future: InkItem[][];
}

export type InkAction =
  | { type: "setTool"; tool: InkTool }
  | { type: "setPenColor"; color: string }
  | { type: "setPenWidth"; width: PenWidth }
  | { type: "setTextSize"; size: number }
  | { type: "toggleBold" }
  | { type: "setTextColor"; color: string }
  | { type: "setColor"; color: string }
  | { type: "setSize"; level: SizeLevel }
  | { type: "add"; item: InkItem }
  | { type: "replaceItems"; items: InkItem[] }
  | { type: "select"; id: string | null }
  | { type: "moveItem"; id: string; dx: number; dy: number }
  | { type: "restyleItem"; id: string; patch: RestylePatch; scope: "pen" | "text" }
  | { type: "deleteItem"; id: string }
  | { type: "deleteSelected" }
  | { type: "clearPage"; page: number }
  | { type: "completeAnimations" }
  | { type: "undo" }
  | { type: "redo" };

export const initialInk: InkState = {
  tool: "pen",
  penColor: INK_COLORS[0].value,
  penWidth: 4,
  textSize: 28,
  textBold: false,
  textColor: INK_COLORS[0].value,
  items: [],
  selectedId: null,
  past: [],
  future: [],
};

let idCounter = 0;
/** A unique id for a new ink item. */
export function newInkId(): string {
  idCounter += 1;
  return `ink-${Date.now().toString(36)}-${idCounter}`;
}

/** Commit a new list of items as one undoable step. */
function commit(state: InkState, items: InkItem[]): InkState {
  if (items === state.items) return state;
  const past = [...state.past, state.items].slice(-HISTORY_LIMIT);
  const selectedId = state.selectedId && items.some((i) => i.id === state.selectedId) ? state.selectedId : null;
  return { ...state, items, past, future: [], selectedId };
}

export interface RestylePatch {
  color?: string;
  width?: PenWidth;
  size?: number;
  bold?: boolean;
}

/** Apply a style to one item. "pen" touches strokes, shapes and paths; "text" touches typed notes and math. */
export function restyleItem(item: InkItem, patch: RestylePatch, scope: "pen" | "text"): InkItem {
  if (scope === "pen") {
    if (item.kind === "stroke") {
      const width = patch.width !== undefined && !item.highlight ? patch.width : item.width;
      const color = patch.color ?? item.color;
      return color === item.color && width === item.width ? item : { ...item, color, width };
    }
    if (item.kind === "shape" || item.kind === "path") {
      const width = patch.width ?? item.width;
      const color = patch.color ?? item.color;
      return color === item.color && width === item.width ? item : { ...item, color, width };
    }
  }
  if (scope === "text" && item.kind === "text") {
    const next = {
      ...item,
      color: patch.color ?? item.color,
      size: patch.size ?? item.size,
      bold: patch.bold ?? item.bold,
    };
    return next.color === item.color && next.size === item.size && next.bold === item.bold ? item : next;
  }
  if (scope === "text" && item.kind === "math") {
    const next = {
      ...item,
      color: patch.color ?? item.color,
      size: patch.size ?? item.size,
    };
    return next.color === item.color && next.size === item.size ? item : next;
  }
  return item;
}

/** Change one item by id. If the function returns the same item, nothing is committed. */
function mapItem(state: InkState, id: string, change: (item: InkItem) => InkItem): InkState {
  let changed = false;
  const items = state.items.map((item) => {
    if (item.id !== id) return item;
    const next = change(item);
    if (next !== item) changed = true;
    return next;
  });
  return changed ? commit(state, items) : state;
}

function restyleSelected(state: InkState, patch: RestylePatch, scope: "pen" | "text"): InkState {
  if (!state.selectedId) return state;
  const id = state.selectedId;
  const items = state.items.map((item) => (item.id === id ? restyleItem(item, patch, scope) : item));
  return commit(state, items);
}

export function inkReducer(state: InkState, action: InkAction): InkState {
  switch (action.type) {
    case "setTool":
      return { ...state, tool: action.tool };
    case "setPenColor": {
      const restyled = restyleSelected(state, { color: action.color }, "pen");
      // Picking a colour switches from the eraser or select to the pen, unless something is selected.
      const tool = state.selectedId || (state.tool !== "eraser" && state.tool !== "select") ? state.tool : "pen";
      return { ...restyled, penColor: action.color, tool };
    }
    case "setPenWidth":
      return { ...restyleSelected(state, { width: action.width }, "pen"), penWidth: action.width };
    case "setTextSize": {
      const size = Math.min(TEXT_SIZE_MAX, Math.max(TEXT_SIZE_MIN, action.size));
      return { ...restyleSelected(state, { size }, "text"), textSize: size };
    }
    case "toggleBold":
      return { ...restyleSelected(state, { bold: !state.textBold }, "text"), textBold: !state.textBold };
    case "setTextColor":
      return { ...restyleSelected(state, { color: action.color }, "text"), textColor: action.color };
    case "setColor": {
      // One colour for the selected ink, and the default for new pen and text, in one undo step.
      const id = state.selectedId;
      const items = id ? state.items.map((i) => (i.id === id ? restyleItem(i, { color: action.color }, i.kind === "text" ? "text" : "pen") : i)) : state.items;
      const changed = items !== state.items ? commit(state, items) : state;
      const tool = !id && (changed.tool === "eraser" || changed.tool === "select") ? "pen" : changed.tool;
      return { ...changed, penColor: action.color, textColor: action.color, tool };
    }
    case "setSize": {
      // One size for the selected ink (thickness for strokes and shapes, font size for text), and the default for new ink.
      const id = state.selectedId;
      const width = SIZE_PEN_WIDTHS[action.level];
      const size = SIZE_TEXT[action.level];
      const items = id ? state.items.map((i) => (i.id === id ? restyleItem(i, { width, size }, i.kind === "text" ? "text" : "pen") : i)) : state.items;
      const changed = items !== state.items ? commit(state, items) : state;
      return { ...changed, penWidth: width, textSize: size };
    }
    case "add":
      return commit(state, [...state.items, action.item]);
    case "replaceItems":
      return commit(state, action.items);
    case "select":
      return { ...state, selectedId: action.id };
    case "moveItem":
      return mapItem(state, action.id, (i) => moveItem(i, action.dx, action.dy));
    case "restyleItem":
      return mapItem(state, action.id, (i) => restyleItem(i, action.patch, action.scope));
    case "deleteItem": {
      if (!state.items.some((i) => i.id === action.id)) return state;
      return commit(state, state.items.filter((i) => i.id !== action.id));
    }
    case "deleteSelected": {
      if (!state.selectedId) return state;
      const id = state.selectedId;
      return commit(state, state.items.filter((i) => i.id !== id));
    }
    case "clearPage":
      return commit(state, state.items.filter((i) => i.page !== action.page));
    case "completeAnimations": {
      let changed = false;
      const items = state.items.map((i) => {
        if (!i.animateWrite) return i;
        changed = true;
        return { ...i, animateWrite: false, animateMs: undefined };
      });
      return changed ? { ...state, items } : state;
    }
    case "undo": {
      const previous = state.past[state.past.length - 1];
      if (!previous) return state;
      return { ...state, items: previous, past: state.past.slice(0, -1), future: [state.items, ...state.future], selectedId: null };
    }
    case "redo": {
      const next = state.future[0];
      if (!next) return state;
      return { ...state, items: next, past: [...state.past, state.items], future: state.future.slice(1), selectedId: null };
    }
  }
}

function distanceToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lengthSquared));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

/** Return rendered width and height of a handwritten LaTeX formula in board units. */
export function estimateMathDimensions(latex: string, size: number): { w: number; h: number } {
  const layout = layoutLatex(latex, size, estimateMeasure);
  return {
    w: Math.max(size * 2.4, Math.min(1420, Math.round(layout.width + size * 1.15))),
    h: Math.max(size * 1.45, Math.round(layout.ascent + layout.descent + 16)),
  };
}

/** The bounding box of an item, in board units, including its line width. */
export function boundsOf(item: InkItem): { left: number; top: number; right: number; bottom: number } {
  if (item.kind === "stroke" || item.kind === "path") {
    const xs = item.points.map((p) => p[0]);
    const ys = item.points.map((p) => p[1]);
    const half = item.width / 2;
    return { left: Math.min(...xs) - half, top: Math.min(...ys) - half, right: Math.max(...xs) + half, bottom: Math.max(...ys) + half };
  }
  if (item.kind === "shape") {
    const half = item.width / 2;
    return {
      left: Math.min(item.x1, item.x2) - half,
      top: Math.min(item.y1, item.y2) - half,
      right: Math.max(item.x1, item.x2) + half,
      bottom: Math.max(item.y1, item.y2) + half,
    };
  }
  if (item.kind === "math") {
    const { w, h } = estimateMathDimensions(item.latex, item.size);
    return { left: item.x, top: item.y, right: item.x + w, bottom: item.y + h };
  }
  // Text (supports multi-line notes separated by \n): measure with real pen stroke widths.
  const lines = item.text.split("\n");
  const scale = item.bold ? 1.06 : 1.0;
  const maxWidth = Math.max(
    item.size * 0.6,
    ...lines.map((l) => measurePenText(l, item.size) * scale)
  );
  return {
    left: item.x,
    top: item.y,
    right: item.x + maxWidth,
    bottom: item.y + lines.length * item.size * 1.25,
  };
}

/** True if the point (x, y) touches the item, with `radius` board units of slack. */
export function hitTest(item: InkItem, x: number, y: number, radius: number): boolean {
  if (item.kind === "stroke") {
    const reach = item.width / 2 + radius;
    return item.points.some(([px, py]) => Math.hypot(px - x, py - y) <= reach);
  }
  if (item.kind === "path") {
    const reach = item.width / 2 + radius;
    for (let i = 1; i < item.points.length; i++) {
      if (distanceToSegment(x, y, item.points[i - 1][0], item.points[i - 1][1], item.points[i][0], item.points[i][1]) <= reach) {
        return true;
      }
    }
    return item.points.some(([px, py]) => Math.hypot(px - x, py - y) <= reach);
  }
  if (item.kind === "shape" && item.shape === "line") {
    return distanceToSegment(x, y, item.x1, item.y1, item.x2, item.y2) <= item.width / 2 + radius;
  }
  const b = boundsOf(item);
  return x >= b.left - radius && x <= b.right + radius && y >= b.top - radius && y <= b.bottom + radius;
}

/** Items that remain after erasing everything the point touches. */
export function eraseAt(items: InkItem[], x: number, y: number, radius: number): InkItem[] {
  return items.filter((item) => !hitTest(item, x, y, radius));
}

/** Estimate natural human stylus writing duration (ms) for an AI-added board item at 1x speed. */
export function estimateItemWriteMs(item: {
  kind: InkItem["kind"];
  text?: string;
  latex?: string;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  points?: [number, number][];
}): number {
  if (item.kind === "text") {
    const chars = (item.text || "").replace(/\s+/g, "").length;
    return Math.max(2000, Math.min(9500, chars * 155));
  }
  if (item.kind === "math") {
    const visible = (item.latex || "")
      .replace(/\\[a-zA-Z]+/g, "X")
      .replace(/[{}^_\s]/g, "");
    return Math.max(2200, Math.min(9500, visible.length * 200 + 550));
  }
  if (item.kind === "shape") {
    const dist = Math.hypot((item.x2 ?? 200) - (item.x1 ?? 0), (item.y2 ?? 80) - (item.y1 ?? 0));
    return Math.max(1050, Math.min(3600, Math.round(dist * 3.3)));
  }
  if (item.points && item.points.length >= 2) {
    let len = 0;
    for (let i = 1; i < item.points.length; i++) {
      len += Math.hypot(item.points[i][0] - item.points[i - 1][0], item.points[i][1] - item.points[i - 1][1]);
    }
    return Math.max(1150, Math.min(4000, Math.round(len * 3.3)));
  }
  return 1500;
}

/** Move an item by (dx, dy) board units. */
export function moveItem(item: InkItem, dx: number, dy: number): InkItem {
  if (dx === 0 && dy === 0) return item;
  if (item.kind === "stroke" || item.kind === "path") {
    return { ...item, points: item.points.map(([px, py]) => [px + dx, py + dy] as [number, number]) };
  }
  if (item.kind === "shape") return { ...item, x1: item.x1 + dx, y1: item.y1 + dy, x2: item.x2 + dx, y2: item.y2 + dy };
  return { ...item, x: item.x + dx, y: item.y + dy };
}
