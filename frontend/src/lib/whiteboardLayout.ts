// Whiteboard layout: places each lesson beat on a fixed 1600x900 board without overlaps.
//
// Pure functions only, so the placement rules can be tested without rendering.
// Positions are computed here from measured text height. The backend's x/y values are
// ignored, because they are fixed guesses that do not account for wrapped text.
// When a beat does not fit on the current page, the board is erased and the beat starts
// a new page, the way a teacher wipes a whiteboard.

export const BOARD = {
  W: 1600,
  H: 900,
  MARGIN: 56,
  GAP: 16,
  CONTENT_W: 1488, // W - 2 * MARGIN
} as const;

const TITLE_SIZE = 40;
const TEXT_SIZE = 27;
const LATEX_SIZE = 32;
const ARROW_H = 34;
const LINE_HEIGHT = 1.22;
const CHAR_WIDTH_RATIO = 0.56; // average glyph width for a sans-serif face, relative to font size
const FONT_SCALES = [1, 0.85, 0.72, 0.6] as const;
const INK = "#3d3d3d"; // graphite, the same pen as the student
const ACCENT = "#3d3d3d"; // one graphite pen for titles, arrows and text

export interface BeatOpInput {
  op: string;
  id: string;
  text?: string;
  latex?: string;
  /** Optional ink colour for a text line (e.g. green for a verified step, red for a mismatch). */
  color?: string;
}

export interface BeatInput {
  beat_number: number;
  title?: string;
  ops: BeatOpInput[];
}

export type PlacedElement =
  | { kind: "text"; id: string; x: number; y: number; lines: string[]; size: number; color: string; bold: boolean }
  | { kind: "latex"; id: string; x: number; y: number; w: number; h: number; latex: string }
  | { kind: "arrow"; id: string; x: number; y: number; length: number };

export interface BoardPage {
  elements: PlacedElement[];
}

export interface BoardState {
  pages: BoardPage[];
  cursorY: number;
  /** Index in the last page where the current beat's elements begin. */
  currentBeatStart: number;
  /** How many elements the current beat contributes. */
  currentBeatCount: number;
}

export function emptyBoard(): BoardState {
  return { pages: [], cursorY: BOARD.MARGIN, currentBeatStart: 0, currentBeatCount: 0 };
}

/** Greedy word wrap using the average glyph width estimate. Never returns an empty list. */
export function wrapText(text: string, size: number, maxWidth: number): string[] {
  const charW = size * CHAR_WIDTH_RATIO;
  const maxChars = Math.max(8, Math.floor(maxWidth / charW));
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  if (words.length === 0) return [""];

  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    // Break very long words that cannot fit a line on their own.
    const pieces: string[] = [];
    let rest = word;
    while (rest.length > maxChars) {
      pieces.push(rest.slice(0, maxChars));
      rest = rest.slice(maxChars);
    }
    pieces.push(rest);
    for (const piece of pieces) {
      const candidate = current ? `${current} ${piece}` : piece;
      if (candidate.length <= maxChars) {
        current = candidate;
      } else {
        lines.push(current);
        current = piece;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

export function textHeight(lineCount: number, size: number): number {
  return Math.ceil(lineCount * size * LINE_HEIGHT);
}

/** Display-math blocks are taller than text. A rough estimate is enough for spacing. */
export function latexHeight(latex: string, size: number): number {
  const extraLines = Math.floor(latex.length / 90);
  return Math.ceil((2.2 + extraLines * 0.9) * size);
}

interface Draft {
  elements: PlacedElement[];
  endY: number;
}

/** Lay one beat out starting at startY with a font scale. Pure; does not mutate state. */
function draftBeat(beat: BeatInput, startY: number, scale: number): Draft {
  const elements: PlacedElement[] = [];
  let y = startY;
  let counter = 0;
  const nextId = (prefix: string) => `${prefix}-${beat.beat_number}-${counter++}`;

  const title = (beat.title ?? "").trim();
  const firstWrite = beat.ops.find((o) => o.op === "write" && o.text)?.text?.trim() ?? "";
  // The backend often repeats the title as the first written line. Skip the duplicate.
  const skipFirstWrite = title.length > 0 && firstWrite.toLowerCase().startsWith(title.toLowerCase());

  if (title) {
    const size = Math.round(TITLE_SIZE * scale);
    const lines = wrapText(title, size, BOARD.CONTENT_W);
    elements.push({ kind: "text", id: nextId("title"), x: BOARD.MARGIN, y, lines, size, color: ACCENT, bold: true });
    y += textHeight(lines.length, size) + BOARD.GAP;
  }

  let skippedWrite = false;
  for (const op of beat.ops) {
    if (op.op === "write" && op.text) {
      if (skipFirstWrite && !skippedWrite && op.text.trim() === firstWrite) {
        skippedWrite = true;
        continue;
      }
      const size = Math.round(TEXT_SIZE * scale);
      const lines = wrapText(op.text, size, BOARD.CONTENT_W);
      elements.push({ kind: "text", id: op.id || nextId("text"), x: BOARD.MARGIN, y, lines, size, color: op.color ?? INK, bold: false });
      y += textHeight(lines.length, size) + BOARD.GAP;
    } else if (op.op === "latex" && op.latex) {
      const size = Math.round(LATEX_SIZE * scale);
      const h = latexHeight(op.latex, size);
      elements.push({ kind: "latex", id: op.id || nextId("latex"), x: BOARD.MARGIN, y, w: BOARD.CONTENT_W, h, latex: op.latex });
      y += h + BOARD.GAP;
    } else if (op.op === "arrow") {
      elements.push({ kind: "arrow", id: op.id || nextId("arrow"), x: BOARD.MARGIN + BOARD.CONTENT_W / 2, y, length: ARROW_H });
      y += ARROW_H + BOARD.GAP / 2;
    }
    // clear_board and highlight ops do not add content, so they are ignored here.
  }

  return { elements, endY: y };
}

/**
 * Place a beat on the board.
 * - Beat 1 of each act starts a fresh page.
 * - If the beat fits on the current page at some font scale, it is added there.
 * - Otherwise the board is erased and the beat starts a new page at the smallest scale.
 *   Anything that still does not fit is cut off with an ellipsis rather than overlapping.
 */
export function placeBeat(state: BoardState, beat: BeatInput): BoardState {
  const limit = BOARD.H - BOARD.MARGIN;
  const startsNewPage = beat.beat_number === 1 || state.pages.length === 0;

  if (!startsNewPage) {
    for (const scale of FONT_SCALES) {
      const draft = draftBeat(beat, state.cursorY, scale);
      if (draft.endY - BOARD.GAP <= limit) {
        const pages = state.pages.map((p, i) =>
          i === state.pages.length - 1 ? { elements: [...p.elements, ...draft.elements] } : p
        );
        const start = state.pages.length ? state.pages[state.pages.length - 1].elements.length : 0;
        return { pages, cursorY: draft.endY, currentBeatStart: start, currentBeatCount: draft.elements.length };
      }
    }
  }

  // Start a new page (erase), then fit the beat at the largest scale that works.
  const freshPages = [...state.pages, { elements: [] as PlacedElement[] }];
  for (const scale of FONT_SCALES) {
    const draft = draftBeat(beat, BOARD.MARGIN, scale);
    if (draft.endY - BOARD.GAP <= limit) {
      freshPages[freshPages.length - 1] = { elements: draft.elements };
      return { pages: freshPages, cursorY: draft.endY, currentBeatStart: 0, currentBeatCount: draft.elements.length };
    }
  }
  const smallest = draftBeat(beat, BOARD.MARGIN, FONT_SCALES[FONT_SCALES.length - 1]);
  const clipped = smallest.elements.filter((el) => el.y < limit);
  freshPages[freshPages.length - 1] = { elements: clipped };
  return { pages: freshPages, cursorY: BOARD.MARGIN, currentBeatStart: 0, currentBeatCount: clipped.length };
}
