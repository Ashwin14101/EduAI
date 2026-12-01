/**
 * Ink state for the OneNote-style board: the student's pen, highlighter, eraser and typed notes.
 *
 * Everything here is pure (no DOM), so the reducer can be reasoned about on its own. Every
 * finished action is one undo step. A drag with the eraser is one step too, because the board
 * commits it with a single "replaceItems" when the pointer is released.
 *
 * Coordinates are in the board's 1600 x 900 space, so ink stays in place when the window resizes.
 */

export const BOARD_W = 1600;
export const BOARD_H = 900;

export type InkTool = "select" | "pen" | "highlighter" | "eraser" | "text";
export type PenWidth = 2 | 4 | 8;

export const INK_COLORS = [
  { name: "Blue", value: "#1e3a8a" },
  { name: "Black", value: "#0f172a" },
  { name: "Red", value: "#b91c1c" },
  { name: "Green", value: "#15803d" },
] as const;

export const PEN_WIDTHS: readonly PenWidth[] = [2, 4, 8];
export const HIGHLIGHT_COLOR = "#facc15";
export const TEXT_SIZE_MIN = 16;
export const TEXT_SIZE_MAX = 64;
export const TEXT_SIZE_STEP = 4;
export const HISTORY_LIMIT = 100;

export interface InkStroke {
  kind: "stroke";
  points: [number, number][];
  color: string;
  width: number;
  highlight: boolean;
}

export interface InkText {
  kind: "text";
  x: number;
  y: number;
  text: string;
  size: number;
  bold: boolean;
  color: string;
}

export type InkItem = InkStroke | InkText;

export interface InkState {
  tool: InkTool;
  penColor: string;
  penWidth: PenWidth;
  textSize: number;
  textBold: boolean;
  textColor: string;
  items: InkItem[];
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
  | { type: "add"; item: InkItem }
  | { type: "replaceItems"; items: InkItem[] }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "clear" };

export const initialInk: InkState = {
  tool: "pen",
  penColor: INK_COLORS[0].value,
  penWidth: 4,
  textSize: 28,
  textBold: false,
  textColor: INK_COLORS[0].value,
  items: [],
  past: [],
  future: [],
};

/** Commit a new list of items as one undoable step. */
function commit(state: InkState, items: InkItem[]): InkState {
  if (items === state.items) return state;
  const past = [...state.past, state.items].slice(-HISTORY_LIMIT);
  return { ...state, items, past, future: [] };
}

export function inkReducer(state: InkState, action: InkAction): InkState {
  switch (action.type) {
    case "setTool":
      return { ...state, tool: action.tool };
    case "setPenColor":
      return { ...state, penColor: action.color, tool: state.tool === "highlighter" ? state.tool : "pen" };
    case "setPenWidth":
      return { ...state, penWidth: action.width };
    case "setTextSize":
      return { ...state, textSize: Math.min(TEXT_SIZE_MAX, Math.max(TEXT_SIZE_MIN, action.size)) };
    case "toggleBold":
      return { ...state, textBold: !state.textBold };
    case "setTextColor":
      return { ...state, textColor: action.color };
    case "add":
      return commit(state, [...state.items, action.item]);
    case "replaceItems":
      return commit(state, action.items);
    case "undo": {
      const previous = state.past[state.past.length - 1];
      if (!previous) return state;
      return { ...state, items: previous, past: state.past.slice(0, -1), future: [state.items, ...state.future] };
    }
    case "redo": {
      const next = state.future[0];
      if (!next) return state;
      return { ...state, items: next, past: [...state.past, state.items], future: state.future.slice(1) };
    }
    case "clear":
      return commit(state, []);
  }
}

/** True if the point (x, y) touches the item, with `radius` board units of slack. */
export function hitTest(item: InkItem, x: number, y: number, radius: number): boolean {
  if (item.kind === "stroke") {
    const reach = item.width / 2 + radius;
    return item.points.some(([px, py]) => Math.hypot(px - x, py - y) <= reach);
  }
  // Text: an approximate box. Glyphs average about 0.55 em wide (0.62 when bold).
  const charWidth = item.size * (item.bold ? 0.62 : 0.55);
  const width = item.text.length * charWidth;
  return x >= item.x - radius && x <= item.x + width + radius && y >= item.y - radius && y <= item.y + item.size * 1.25 + radius;
}

/** Items that remain after erasing everything the point touches. */
export function eraseAt(items: InkItem[], x: number, y: number, radius: number): InkItem[] {
  return items.filter((item) => !hitTest(item, x, y, radius));
}
