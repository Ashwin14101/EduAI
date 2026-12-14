/**
 * OneNoteBoard: the OneNote-style frame around a lesson board.
 *
 * It provides the ribbon, a page list on the left, and a sheet of ruled paper with zoom. The lesson
 * board is passed as children. The student's ink is drawn on top of it in the board's 1600 x 900
 * coordinates. Each page (lesson step) has its own ink. Ink can be selected, moved, restyled and
 * deleted, and the same operations are available to the agent as board tools (see boardTools.ts).
 *
 * Speed: pointer movement is batched to one state update per animation frame, so drawing and
 * dragging stay smooth on long strokes and crowded pages. The ink for the current page is memoised,
 * and only the ink layer re-renders during a drag, not the lesson board behind it.
 */

"use client";

import React, { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { OneNotePage, OneNotePageList } from "@/components/onenote/OneNotePageList";
import { OneNoteRibbon, ZOOM_MAX, ZOOM_MIN, ZOOM_STEP } from "@/components/onenote/OneNoteRibbon";
import { WobbleFilter } from "@/components/board/handwriting";
import { installBoardBridge, setActiveBoard } from "@/components/onenote/boardRegistry";
import { STUDIO } from "@/components/onenote/studioTheme";
import { HAND_FONT, Measure, layoutLatex } from "@/lib/handMath";
import { PenFallbackGlyph, PenStrokeOut, layoutPenText, measurePenText } from "@/lib/penStrokes";
import {
  BOARD_H,
  BOARD_W,
  HIGHLIGHT_COLOR,
  HIGHLIGHT_WIDTH,
  InkItem,
  InkShape,
  MAX_BOARD_H,
  ShapeKind,
  boundsOf,
  eraseAt,
  estimateItemWriteMs,
  hitTest,
  initialInk,
  inkReducer,
  moveItem,
  newInkId,
} from "@/components/onenote/inkStore";

const FONT = HAND_FONT;
const ERASER_RADIUS = 14;
const SELECT_RADIUS = 6;
const HIGHLIGHT_OPACITY = 0.35;
const MIN_SHAPE_LENGTH = 4;

export interface OneNoteBoardProps {
  pages: OneNotePage[];
  selected: number;
  onSelect: (index: number) => void;
  pagesLabel: string;
  onAddPage?: () => void;
  writeSpeed?: number;
  paused?: boolean;
  defaultShowPages?: boolean;
  focusSectionY?: number | null;
  /** Show the drawing ribbon (pen, shapes, eraser, zoom). Hidden gives the student a clean sheet. */
  showTools?: boolean;
  children?: React.ReactNode;
}

type Point = [number, number];

type Gesture =
  | { kind: "stroke"; points: Point[] }
  | { kind: "shape"; shape: ShapeKind; start: Point; end: Point }
  | { kind: "erase" }
  | { kind: "move"; id: string; start: Point; delta: Point };

/** Smooth quadratic midpoint Bezier spline so human & AI strokes flow like real stylus ink. */
function pathFor(points: Point[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) {
    const [x, y] = points[0];
    return `M${x.toFixed(1)},${y.toFixed(1)} L${(x + 0.5).toFixed(1)},${y.toFixed(1)}`;
  }
  if (points.length === 2) {
    return `M${points[0][0].toFixed(1)},${points[0][1].toFixed(1)} L${points[1][0].toFixed(1)},${points[1][1].toFixed(1)}`;
  }
  let d = `M${points[0][0].toFixed(1)},${points[0][1].toFixed(1)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const mx = (points[i][0] + points[i + 1][0]) * 0.5;
    const my = (points[i][1] + points[i + 1][1]) * 0.5;
    d += ` Q${points[i][0].toFixed(1)},${points[i][1].toFixed(1)} ${mx.toFixed(1)},${my.toFixed(1)}`;
  }
  const last = points[points.length - 1];
  d += ` L${last[0].toFixed(1)},${last[1].toFixed(1)}`;
  return d;
}

function pointAlongPolyline(points: Point[], t: number): Point {
  if (points.length === 0) return [0, 0];
  if (points.length === 1) return points[0];
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * (points.length - 1);
  const idx = Math.min(points.length - 2, Math.floor(scaled));
  const frac = scaled - idx;
  return [
    points[idx][0] + (points[idx + 1][0] - points[idx][0]) * frac,
    points[idx][1] + (points[idx + 1][1] - points[idx][1]) * frac,
  ];
}

/** Hand-sketched organic SVG path + live stylus tip position for lines, rectangles, and ellipses. */
function shapePathAndTip(item: InkShape, progress: number): { d: string; tip: Point } {
  const t = Math.max(0, Math.min(1, progress));
  if (item.shape === "line") {
    const mx = (item.x1 + item.x2) * 0.5;
    const my = (item.y1 + item.y2) * 0.5 - 1.4;
    const d = `M${item.x1.toFixed(1)},${item.y1.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${item.x2.toFixed(1)},${item.y2.toFixed(1)}`;
    return {
      d,
      tip: [item.x1 + (item.x2 - item.x1) * t, item.y1 + (item.y2 - item.y1) * t],
    };
  }
  if (item.shape === "rect") {
    const x0 = Math.min(item.x1, item.x2);
    const y0 = Math.min(item.y1, item.y2);
    const x1 = Math.max(item.x1, item.x2);
    const y1 = Math.max(item.y1, item.y2);
    const d =
      `M${x0.toFixed(1)},${y0.toFixed(1)} ` +
      `Q${((x0 + x1) * 0.5).toFixed(1)},${(y0 - 1.2).toFixed(1)} ${x1.toFixed(1)},${y0.toFixed(1)} ` +
      `Q${(x1 + 1.1).toFixed(1)},${((y0 + y1) * 0.5).toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)} ` +
      `Q${((x0 + x1) * 0.5).toFixed(1)},${(y1 + 1.2).toFixed(1)} ${x0.toFixed(1)},${y1.toFixed(1)} ` +
      `Q${(x0 - 1.1).toFixed(1)},${((y0 + y1) * 0.5).toFixed(1)} ${x0.toFixed(1)},${y0.toFixed(1)}`;
    const corners: Point[] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
    return { d, tip: pointAlongPolyline(corners, t) };
  }
  const cx = (item.x1 + item.x2) * 0.5;
  const cy = (item.y1 + item.y2) * 0.5;
  const rx = Math.max(2, Math.abs(item.x2 - item.x1) * 0.5);
  const ry = Math.max(2, Math.abs(item.y2 - item.y1) * 0.5);
  const k = 0.552;
  const d =
    `M${cx.toFixed(1)},${(cy - ry).toFixed(1)} ` +
    `C${(cx + rx * k).toFixed(1)},${(cy - ry).toFixed(1)} ${(cx + rx).toFixed(1)},${(cy - ry * k).toFixed(1)} ${(cx + rx).toFixed(1)},${cy.toFixed(1)} ` +
    `C${(cx + rx).toFixed(1)},${(cy + ry * k).toFixed(1)} ${(cx + rx * k).toFixed(1)},${(cy + ry).toFixed(1)} ${cx.toFixed(1)},${(cy + ry).toFixed(1)} ` +
    `C${(cx - rx * k).toFixed(1)},${(cy + ry).toFixed(1)} ${(cx - rx).toFixed(1)},${(cy + ry * k).toFixed(1)} ${(cx - rx).toFixed(1)},${cy.toFixed(1)} ` +
    `C${(cx - rx).toFixed(1)},${(cy - ry * k).toFixed(1)} ${(cx - rx * k).toFixed(1)},${(cy - ry).toFixed(1)} ${(cx + 1.5).toFixed(1)},${(cy - ry + 0.6).toFixed(1)}`;
  const ang = -Math.PI * 0.5 + t * Math.PI * 2;
  return { d, tip: [cx + Math.cos(ang) * rx, cy + Math.sin(ang) * ry] };
}

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
}

/** Erase on one page only: items on other pages are never touched. */
function eraseOnPage(items: InkItem[], page: number, x: number, y: number): InkItem[] {
  const visible = items.filter((i) => i.page === page);
  const keep = new Set(eraseAt(visible, x, y, ERASER_RADIUS).map((i) => i.id));
  return items.filter((i) => i.page !== page || keep.has(i.id));
}

/** The top-most item on this page under the point. */
function topmostAt(items: InkItem[], x: number, y: number): InkItem | undefined {
  for (let i = items.length - 1; i >= 0; i--) {
    if (hitTest(items[i], x, y, SELECT_RADIUS)) return items[i];
  }
  return undefined;
}

function arrowHeadPolygon(points: Point[], size = 14): string | null {
  if (points.length < 2) return null;
  const [x2, y2] = points[points.length - 1];
  let i = points.length - 2;
  while (i > 0 && Math.hypot(x2 - points[i][0], y2 - points[i][1]) < 1) i--;
  const [x1, y1] = points[i];
  const angle = Math.atan2(y2 - y1, x2 - x1);
  if (!Number.isFinite(angle)) return null;
  const wing = Math.PI / 7;
  const p1: Point = [x2 - size * Math.cos(angle - wing), y2 - size * Math.sin(angle - wing)];
  const p2: Point = [x2 - size * Math.cos(angle + wing), y2 - size * Math.sin(angle + wing)];
  return `${x2.toFixed(1)},${y2.toFixed(1)} ${p1[0].toFixed(1)},${p1[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
}

interface RenderedInkResult {
  node: React.ReactNode;
  penTip: Point | null;
}

function renderInkItem(item: InkItem, measure: Measure, progress = 1): RenderedInkResult {
  if (progress <= 0) return { node: null, penTip: null };
  const key = item.id;
  const writing = progress < 1;

  if (item.kind === "stroke") {
    const partialPts = writing
      ? item.points.slice(0, Math.max(2, Math.ceil(item.points.length * progress)))
      : item.points;
    return {
      node: (
        <path
          key={key}
          className="onenote-ink-item"
          d={pathFor(partialPts)}
          fill="none"
          stroke={item.color}
          strokeWidth={item.width}
          strokeOpacity={item.highlight ? HIGHLIGHT_OPACITY : 1}
          strokeLinecap={item.highlight ? "butt" : "round"}
          strokeLinejoin="round"
          filter={item.highlight ? undefined : "url(#ink-wobble)"}
        />
      ),
      penTip: writing ? pointAlongPolyline(item.points, progress) : null,
    };
  }

  if (item.kind === "path") {
    const pts = writing && item.dashed
      ? item.points.slice(0, Math.max(2, Math.ceil(item.points.length * progress)))
      : item.points;
    const head = (!writing || progress >= 0.92) && item.arrowEnd
      ? arrowHeadPolygon(pts, Math.max(12, item.width * 3.5))
      : null;
    return {
      node: (
        <g key={key} className="onenote-ink-item" filter="url(#ink-wobble)">
          <path
            d={pathFor(pts)}
            fill="none"
            stroke={item.color}
            strokeWidth={item.width}
            pathLength={!item.dashed && writing ? 1 : undefined}
            strokeDasharray={item.dashed ? "10 7" : writing ? "1" : undefined}
            strokeDashoffset={!item.dashed && writing ? 1 - progress : undefined}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {head ? <polygon points={head} fill={item.color} /> : null}
        </g>
      ),
      penTip: writing ? pointAlongPolyline(item.points, progress) : null,
    };
  }

  if (item.kind === "shape") {
    const { d, tip } = shapePathAndTip(item, progress);
    return {
      node: (
        <path
          key={key}
          className="onenote-ink-item"
          d={d}
          stroke={item.color}
          strokeWidth={item.width}
          fill="none"
          pathLength={writing ? 1 : undefined}
          strokeDasharray={writing ? "1" : undefined}
          strokeDashoffset={writing ? 1 - progress : undefined}
          strokeLinecap="round"
          strokeLinejoin="round"
          filter="url(#ink-wobble)"
        />
      ),
      penTip: writing ? tip : null,
    };
  }

interface PenStyledStroke {
  d: string;
  points: Point[];
  weight: number;
  strokeWidth: number;
  color: string;
  key: string;
}

function renderSequentialPenStrokes(
  styledStrokes: PenStyledStroke[],
  fallbacks: Array<PenFallbackGlyph & { color: string }>,
  progress: number,
  originX = 0,
  originY = 0
): { elements: React.ReactNode[]; tip: Point | null } {
  const writing = progress < 1;
  const elements: React.ReactNode[] = [];
  let tip: Point | null = null;

  if (!writing) {
    for (const st of styledStrokes) {
      elements.push(
        <path
          key={st.key}
          d={st.d}
          fill="none"
          stroke={st.color}
          strokeWidth={st.strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    }
  } else {
    const totalW = Math.max(0.5, styledStrokes.reduce((acc, s) => acc + s.weight, 0));
    let budget = Math.max(0, Math.min(1, progress)) * totalW;
    for (const st of styledStrokes) {
      if (budget <= 0) break;
      const frac = Math.min(1, budget / st.weight);
      budget -= st.weight;
      const inProgress = frac < 1;
      elements.push(
        <path
          key={st.key}
          d={st.d}
          fill="none"
          stroke={st.color}
          strokeWidth={st.strokeWidth}
          pathLength={inProgress ? 1 : undefined}
          strokeDasharray={inProgress ? "1" : undefined}
          strokeDashoffset={inProgress ? 1 - frac : undefined}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
      const pt = pointAlongPolyline(st.points, frac);
      tip = [originX + pt[0], originY + pt[1]];
    }
  }

  if (fallbacks.length > 0 && (!writing || progress >= 0.92)) {
    fallbacks.forEach((fb, idx) => {
      elements.push(
        <text
          key={`fb-${idx}`}
          x={fb.x}
          y={fb.y}
          fontFamily={FONT}
          fontSize={fb.size}
          fontWeight={600}
          fill={fb.color}
          dominantBaseline="alphabetic"
        >
          {fb.ch}
        </text>
      );
    });
  }

  return { elements, tip };
}

  if (item.kind === "math") {
    const layout = layoutLatex(item.latex, item.size, measure);
    const baselineY = item.y + Math.max(layout.ascent, item.size * 0.72) + 4;
    const badge = item.status === "verified" ? "✓" : item.status === "mismatch" ? "✗" : null;
    const badgeColor = item.status === "verified" ? "#15803d" : "#b91c1c";
    const barStrokeW = Math.max(2.0, item.size * 0.072);

    type SortableStroke = PenStyledStroke & { sortX: number };
    const sortable: SortableStroke[] = [];
    const fallbacks: Array<PenFallbackGlyph & { color: string }> = [];

    layout.glyphs.forEach((g, idx) => {
      const pen = layoutPenText(g.text, g.x, g.y - g.size * 0.78, g.size, `${item.id}-g${idx}`);
      const sw = Math.max(1.6, g.size * 0.062);
      pen.strokes.forEach((st: PenStrokeOut, sIdx: number) => {
        const minX = st.points.length > 0 ? Math.min(...st.points.map((p) => p[0])) : g.x;
        sortable.push({
          ...st,
          strokeWidth: sw,
          color: item.color,
          key: `m-${idx}-${sIdx}`,
          sortX: minX + g.y * 0.05,
        });
      });
      pen.fallbacks.forEach((fb) => fallbacks.push({ ...fb, color: item.color }));
    });

    layout.strokes.forEach((s, idx) => {
      const midX = (s.x1 + s.x2) * 0.5;
      const midY = (s.y1 + s.y2) * 0.5 - 0.8;
      const pts: Point[] = [[s.x1, s.y1], [midX, midY], [s.x2, s.y2]];
      sortable.push({
        d: `M${s.x1.toFixed(1)},${s.y1.toFixed(1)} Q${midX.toFixed(1)},${midY.toFixed(1)} ${s.x2.toFixed(1)},${s.y2.toFixed(1)}`,
        points: pts,
        weight: 1.4,
        strokeWidth: barStrokeW,
        color: item.color,
        key: `bar-${idx}`,
        sortX: Math.min(s.x1, s.x2) + 2,
      });
    });

    if (badge) {
      const bLayout = layoutPenText(
        badge,
        layout.width + Math.round(item.size * 0.42),
        -Math.round(item.size * 0.76),
        Math.round(item.size * 0.92),
        `${item.id}-badge`
      );
      bLayout.strokes.forEach((st, sIdx) => {
        sortable.push({
          ...st,
          strokeWidth: Math.max(2.4, item.size * 0.08),
          color: badgeColor,
          key: `badge-${sIdx}`,
          sortX: layout.width + 9999,
        });
      });
    }

    sortable.sort((a, b) => a.sortX - b.sortX);
    const { elements, tip } = renderSequentialPenStrokes(sortable, fallbacks, progress, item.x, baselineY);

    return {
      node: (
        <g
          key={key}
          className="onenote-ink-item"
          data-pen-strokes="true"
          transform={`translate(${item.x}, ${baselineY})`}
        >
          {elements}
        </g>
      ),
      penTip: writing ? tip : null,
    };
  }

  // Handwritten text / multi-line notes: drawn letter-by-letter using genuine vector pen strokes
  const lines = item.text.split("\n");
  const lh = item.size * 1.24;
  const textStrokeW = Math.max(1.65, item.size * (item.bold ? 0.072 : 0.056));
  const allStrokes: PenStyledStroke[] = [];
  const allFallbacks: Array<PenFallbackGlyph & { color: string }> = [];

  lines.forEach((line, lIdx) => {
    const lineLayout = layoutPenText(line, item.x, item.y + lIdx * lh, item.size, `${item.id}-l${lIdx}`);
    lineLayout.strokes.forEach((st, sIdx) => {
      allStrokes.push({
        ...st,
        strokeWidth: textStrokeW,
        color: item.color,
        key: `t-${lIdx}-${sIdx}`,
      });
    });
    lineLayout.fallbacks.forEach((fb) => allFallbacks.push({ ...fb, color: item.color }));
  });

  const { elements, tip } = renderSequentialPenStrokes(allStrokes, allFallbacks, progress, 0, 0);

  return {
    node: (
      <g key={key} className="onenote-ink-item" data-pen-strokes="true">
        {elements}
      </g>
    ),
    penTip: writing ? tip : null,
  };
}

export function OneNoteBoard({
  pages,
  selected,
  onSelect,
  pagesLabel,
  onAddPage,
  writeSpeed = 1,
  paused = false,
  defaultShowPages = false,
  focusSectionY = null,
  showTools = true,
  children,
}: OneNoteBoardProps) {
  const [ink, dispatch] = useReducer(inkReducer, initialInk);
  const [zoom, setZoom] = useState(100);
  const [showPages, setShowPages] = useState(defaultShowPages);
  const [gestureState, setGestureState] = useState<Gesture | null>(null);
  const [liveState, setLiveState] = useState<InkItem[] | null>(null); // the eraser's or mover's in-progress result
  const [pendingText, setPendingText] = useState<Point | null>(null);
  const [draft, setDraft] = useState("");
  const [pendingMath, setPendingMath] = useState<Point | null>(null);
  const [mathDraft, setMathDraft] = useState("");
  const [pageTimestamp, setPageTimestamp] = useState("");
  const [animFrame, setAnimFrame] = useState<{ activeId: string | null; progress: number; tick: number }>({
    activeId: null,
    progress: 1,
    tick: 0,
  });

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const overlayRef = useRef<SVGSVGElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const mathInputRef = useRef<HTMLInputElement | null>(null);

  // Refs hold the latest values for pointer handlers and tool calls, so they never work from a stale copy.
  const inkRef = useRef(ink);
  const selectedRef = useRef(selected);
  const sheetHeightRef = useRef(BOARD_H);
  const writeSpeedRef = useRef(writeSpeed);
  const pausedAnimRef = useRef(paused);
  const lastFrameTimeRef = useRef<number | null>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const liveRef = useRef<InkItem[] | null>(null);
  const pendingPointRef = useRef<Point | null>(null);
  const frameRef = useRef<number | null>(null);
  const animRafRef = useRef<number | null>(null);
  const completedAnimIdsRef = useRef<Set<string>>(new Set());
  const animQueueRef = useRef<Array<{ id: string; durationMs: number }>>([]);
  const activeAnimRef = useRef<{ id: string; startTime: number; durationMs: number } | null>(null);
  const userScrollPauseUntilRef = useRef<number>(0);
  const userZoomedRef = useRef<boolean>(false);

  inkRef.current = ink;
  selectedRef.current = selected;
  writeSpeedRef.current = writeSpeed;
  pausedAnimRef.current = paused;

  const setGesture = (g: Gesture | null) => {
    gestureRef.current = g;
    setGestureState(g);
  };
  const setLive = (items: InkItem[] | null) => {
    liveRef.current = items;
    setLiveState(items);
  };

  // Initialize OneNote page header timestamp client-side
  useEffect(() => {
    const now = new Date();
    const datePart = new Intl.DateTimeFormat("en-GB", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    }).format(now);
    const timePart = new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(now);
    setPageTimestamp(`${datePart}    ${timePart}`);
  }, []);

  // Register this board so the agent's tools (and window.eduBoard) act on it.
  useEffect(() => {
    setActiveBoard({ getState: () => inkRef.current, getPage: () => selectedRef.current, dispatch });
    installBoardBridge();
    return () => setActiveBoard(null);
  }, []);

  // Focus the text box after the press has finished, so the browser's focus change on
  // mouse-down does not close it straight away.
  useEffect(() => {
    if (!pendingText) return;
    const id = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, [pendingText]);

  useEffect(() => {
    if (!pendingMath) return;
    const id = window.setTimeout(() => mathInputRef.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, [pendingMath]);

  // Each page has its own ink: drop the selection when the page changes.
  useEffect(() => {
    dispatch({ type: "select", id: null });
  }, [selected]);

  // Keyboard: Ctrl+Z / Ctrl+Y (Ctrl+Shift+Z) for undo and redo, Delete to remove the selection,
  // Escape to clear it. None of these act while the student is typing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      if (e.key === "Escape") {
        dispatch({ type: "select", id: null });
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        dispatch({ type: "deleteSelected" });
        return;
      }
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key === "z" && !e.shiftKey) {
        e.preventDefault();
        dispatch({ type: "undo" });
      } else if (key === "y" || (key === "z" && e.shiftKey)) {
        e.preventDefault();
        dispatch({ type: "redo" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Cancel pending animation frames when the board unmounts.
  useEffect(() => () => {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    if (animRafRef.current !== null) cancelAnimationFrame(animRafRef.current);
  }, []);

  const toBoard = (clientX: number, clientY: number): Point | null => {
    const svg = overlayRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return null;
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const p = pt.matrixTransform(ctm.inverse());
    return [Math.max(0, Math.min(BOARD_W, p.x)), Math.max(0, Math.min(sheetHeightRef.current, p.y))];
  };

  /** Apply the latest pointer position to the gesture. Runs at most once per animation frame. */
  const applyPending = () => {
    const p = pendingPointRef.current;
    pendingPointRef.current = null;
    const g = gestureRef.current;
    if (!p || !g) return;
    if (g.kind === "stroke") {
      setGesture({ ...g, points: [...g.points, p] });
    } else if (g.kind === "shape") {
      setGesture({ ...g, end: p });
    } else if (g.kind === "erase") {
      setLive(eraseOnPage(liveRef.current ?? inkRef.current.items, selectedRef.current, p[0], p[1]));
    } else {
      const delta: Point = [p[0] - g.start[0], p[1] - g.start[1]];
      setGesture({ ...g, delta });
      setLive(inkRef.current.items.map((i) => (i.id === g.id ? moveItem(i, delta[0], delta[1]) : i)));
    }
  };

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const p = toBoard(e.clientX, e.clientY);
    if (!p) return;
    const [x, y] = p;
    const tool = inkRef.current.tool;
    const page = selectedRef.current;
    if (tool === "select") {
      const hit = topmostAt(inkRef.current.items.filter((i) => i.page === page), x, y);
      dispatch({ type: "select", id: hit?.id ?? null });
      if (hit) {
        setGesture({ kind: "move", id: hit.id, start: p, delta: [0, 0] });
        setLive(inkRef.current.items);
        e.currentTarget.setPointerCapture?.(e.pointerId);
      }
    } else if (tool === "pen" || tool === "highlighter") {
      setGesture({ kind: "stroke", points: [p] });
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } else if (tool === "eraser") {
      setGesture({ kind: "erase" });
      setLive(eraseOnPage(inkRef.current.items, page, x, y));
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } else if (tool === "text") {
      setPendingMath(null);
      setPendingText(p);
      setDraft("");
    } else if (tool === "math") {
      setPendingText(null);
      setPendingMath(p);
      setMathDraft("");
    } else {
      const shape: ShapeKind = tool === "line" ? "line" : tool === "rect" ? "rect" : "ellipse";
      setGesture({ kind: "shape", shape, start: p, end: p });
      e.currentTarget.setPointerCapture?.(e.pointerId);
    }
  };

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!gestureRef.current) return;
    const p = toBoard(e.clientX, e.clientY);
    if (!p) return;
    pendingPointRef.current = p;
    if (frameRef.current === null) {
      frameRef.current = requestAnimationFrame(() => {
        frameRef.current = null;
        applyPending();
      });
    }
  };

  /** End the gesture: apply any position not yet drawn, then commit it as one undo step. */
  const finishGesture = () => {
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
    applyPending();
    const g = gestureRef.current;
    const lv = liveRef.current;
    const current = inkRef.current;
    if (g) {
      if (g.kind === "stroke" && g.points.length > 1) {
        const highlight = current.tool === "highlighter";
        dispatch({
          type: "add",
          item: {
            id: newInkId(),
            page: selectedRef.current,
            kind: "stroke",
            points: g.points,
            color: highlight ? HIGHLIGHT_COLOR : current.penColor,
            width: highlight ? HIGHLIGHT_WIDTH : current.penWidth,
            highlight,
          },
        });
      } else if (g.kind === "shape") {
        const [sx, sy] = g.start;
        const [ex, ey] = g.end;
        if (Math.hypot(ex - sx, ey - sy) > MIN_SHAPE_LENGTH) {
          dispatch({
            type: "add",
            item: {
              id: newInkId(),
              page: selectedRef.current,
              kind: "shape",
              shape: g.shape,
              x1: sx,
              y1: sy,
              x2: ex,
              y2: ey,
              color: current.penColor,
              width: current.penWidth,
            },
          });
        }
      } else if (g.kind === "erase" && lv && lv.length !== current.items.length) {
        dispatch({ type: "replaceItems", items: lv });
      } else if (g.kind === "move" && lv && (g.delta[0] !== 0 || g.delta[1] !== 0)) {
        dispatch({ type: "replaceItems", items: lv });
      }
    }
    setGesture(null);
    setLive(null);
  };

  const commitText = () => {
    const text = draft.trim();
    if (pendingText && text) {
      dispatch({
        type: "add",
        item: {
          id: newInkId(),
          page: selected,
          kind: "text",
          x: pendingText[0],
          y: pendingText[1],
          text: text.slice(0, 80),
          size: ink.textSize,
          bold: ink.textBold,
          color: ink.textColor,
        },
      });
    }
    setPendingText(null);
    setDraft("");
  };

  const commitMath = () => {
    const latex = mathDraft.trim().replace(/^\$+|\$+$/g, "");
    if (pendingMath && latex) {
      dispatch({
        type: "add",
        item: {
          id: newInkId(),
          page: selected,
          kind: "math",
          x: pendingMath[0],
          y: pendingMath[1],
          latex: latex.slice(0, 500),
          size: Math.max(28, ink.textSize),
          color: ink.textColor,
        },
      });
    }
    setPendingMath(null);
    setMathDraft("");
  };

  const measure: Measure = measurePenText;
  const gesture = gestureState;
  const live = liveState;
  const liveItems = live ?? ink.items;
  const pageItems = useMemo(() => liveItems.filter((i) => i.page === selected), [liveItems, selected]);
  const pageInkCount = useMemo(() => ink.items.filter((i) => i.page === selected).length, [ink.items, selected]);

  // Endless OneNote vertical paper: keep generous fresh white space below lowest ink for seamless panning.
  const sheetHeight = useMemo(() => {
    let maxBottom = 0;
    for (const item of pageItems) {
      const b = boundsOf(item);
      if (b.bottom > maxBottom) maxBottom = b.bottom;
    }
    return Math.min(MAX_BOARD_H, Math.max(BOARD_H, Math.ceil((maxBottom + 920) / 64) * 64));
  }, [pageItems]);
  sheetHeightRef.current = sheetHeight;

  // Progressive stylus writing queue for AI-added ink items (`item.animateWrite === true`).
  useEffect(() => {
    const animateMap = new Map<string, InkItem>();
    for (const item of pageItems) {
      if (item.animateWrite) {
        animateMap.set(item.id, item);
      } else if (!completedAnimIdsRef.current.has(item.id)) {
        // Items flagged completeAnimations / static strokes should not remain paused in queue
        completedAnimIdsRef.current.add(item.id);
      }
    }

    if (writeSpeedRef.current >= 10) {
      let changed = false;
      for (const item of pageItems) {
        if (item.animateWrite && !completedAnimIdsRef.current.has(item.id)) {
          completedAnimIdsRef.current.add(item.id);
          changed = true;
        }
      }
      animQueueRef.current = [];
      activeAnimRef.current = null;
      lastFrameTimeRef.current = null;
      if (animRafRef.current !== null) {
        cancelAnimationFrame(animRafRef.current);
        animRafRef.current = null;
      }
      if (changed) setAnimFrame((prev) => ({ activeId: null, progress: 1, tick: prev.tick + 1 }));
      return;
    }

    // Drop canceled / already-completed items from pending animation state
    animQueueRef.current = animQueueRef.current.filter(
      (q) => animateMap.has(q.id) && !completedAnimIdsRef.current.has(q.id)
    );
    if (activeAnimRef.current && (!animateMap.has(activeAnimRef.current.id) || completedAnimIdsRef.current.has(activeAnimRef.current.id))) {
      activeAnimRef.current = null;
      setAnimFrame((prev) => ({ activeId: null, progress: 1, tick: prev.tick + 1 }));
    }

    const queuedIds = new Set(animQueueRef.current.map((q) => q.id));
    for (const item of pageItems) {
      if (
        item.animateWrite &&
        !completedAnimIdsRef.current.has(item.id) &&
        activeAnimRef.current?.id !== item.id &&
        !queuedIds.has(item.id)
      ) {
        const hasClock = typeof item.animateMs === "number" && item.animateMs > 0;
        const durationMs = hasClock ? (item.animateMs as number) : estimateItemWriteMs(item);
        animQueueRef.current.push({ id: item.id, durationMs });
      }
    }

    const stepLoop = (now: number) => {
      const dt = lastFrameTimeRef.current !== null ? now - lastFrameTimeRef.current : 0;
      lastFrameTimeRef.current = now;

      if (writeSpeedRef.current >= 10) {
        for (const q of animQueueRef.current) completedAnimIdsRef.current.add(q.id);
        if (activeAnimRef.current) completedAnimIdsRef.current.add(activeAnimRef.current.id);
        animQueueRef.current = [];
        activeAnimRef.current = null;
        lastFrameTimeRef.current = null;
        animRafRef.current = null;
        setAnimFrame((prev) => ({ activeId: null, progress: 1, tick: prev.tick + 1 }));
        return;
      }

      if (pausedAnimRef.current && activeAnimRef.current) {
        activeAnimRef.current.startTime += dt;
        animRafRef.current = requestAnimationFrame(stepLoop);
        return;
      }

      if (!activeAnimRef.current) {
        const next = animQueueRef.current.shift();
        if (!next) {
          lastFrameTimeRef.current = null;
          animRafRef.current = null;
          setAnimFrame((prev) => (prev.activeId === null ? prev : { activeId: null, progress: 1, tick: prev.tick + 1 }));
          return;
        }
        const matched = animateMap.get(next.id);
        const rawDur =
          matched && typeof matched.animateMs === "number" && matched.animateMs > 0
            ? next.durationMs
            : Math.max(80, next.durationMs / Math.max(0.25, writeSpeedRef.current));
        activeAnimRef.current = {
          id: next.id,
          startTime: now,
          durationMs: Math.max(80, rawDur),
        };
      }

      const active = activeAnimRef.current;
      const prog = Math.min(1, (now - active.startTime) / active.durationMs);
      if (prog >= 1) {
        completedAnimIdsRef.current.add(active.id);
        activeAnimRef.current = null;
        setAnimFrame((prev) => ({ activeId: null, progress: 1, tick: prev.tick + 1 }));
      } else {
        setAnimFrame((prev) => ({ activeId: active.id, progress: prog, tick: prev.tick }));
      }
      animRafRef.current = requestAnimationFrame(stepLoop);
    };

    if ((activeAnimRef.current || animQueueRef.current.length > 0) && animRafRef.current === null) {
      animRafRef.current = requestAnimationFrame(stepLoop);
    }
  }, [pageItems, writeSpeed]);

  const { renderedInk, activePen } = useMemo(() => {
    const nodes: React.ReactNode[] = [];
    let pen: { tip: Point; color: string } | null = null;
    for (const item of pageItems) {
      let itemProgress = 1;
      if (item.animateWrite && !completedAnimIdsRef.current.has(item.id)) {
        itemProgress = animFrame.activeId === item.id ? animFrame.progress : 0;
      }
      const res = renderInkItem(item, measure, itemProgress);
      if (res.node) nodes.push(res.node);
      if (res.penTip) pen = { tip: res.penTip, color: item.color };
    }
    return { renderedInk: nodes, activePen: pen };
  }, [pageItems, measure, animFrame]);

  const isPenActive = Boolean(activePen);

  // Keep board at 100% width by default so both left and right columns never clip horizontally.
  useEffect(() => {
    if (userZoomedRef.current) return;
    setZoom(100);
  }, [isPenActive]);

  // Pan cleanly to the next fresh white region of the same OneNote board when starting a new part or follow-up.
  useEffect(() => {
    if (!focusSectionY || focusSectionY <= 100 || Date.now() < userScrollPauseUntilRef.current) return;
    const scroller = scrollRef.current;
    const svg = overlayRef.current;
    if (!scroller || !svg) return;
    const svgHeightPx = svg.clientHeight;
    if (svgHeightPx <= 0) return;
    const targetPxY = (focusSectionY / sheetHeight) * svgHeightPx + 6;
    scroller.scrollTo({
      top: Math.max(0, targetPxY - 36),
      behavior: "smooth",
    });
  }, [focusSectionY, sheetHeight]);

  // Smoothly auto-scroll the OneNote sheet to keep the moving stylus pen nib + fresh white space below in view.
  useEffect(() => {
    if (!activePen || Date.now() < userScrollPauseUntilRef.current) return;
    const scroller = scrollRef.current;
    const svg = overlayRef.current;
    if (!scroller || !svg) return;
    const svgHeightPx = svg.clientHeight;
    if (svgHeightPx <= 0) return;
    const tipPxY = (activePen.tip[1] / sheetHeight) * svgHeightPx + 12;
    const viewTop = scroller.scrollTop;
    const viewH = scroller.clientHeight;
    if (tipPxY > viewTop + viewH * 0.76 || tipPxY < viewTop + 28) {
      scroller.scrollTo({
        top: Math.max(0, tipPxY - viewH * 0.28),
        behavior: "smooth",
      });
    }
  }, [activePen, sheetHeight]);

  // The preview shown while a shape is being dragged out.
  const previewShape: InkItem | null =
    gesture && gesture.kind === "shape"
      ? {
          id: "preview",
          page: selected,
          kind: "shape",
          shape: gesture.shape,
          x1: gesture.start[0],
          y1: gesture.start[1],
          x2: gesture.end[0],
          y2: gesture.end[1],
          color: ink.penColor,
          width: ink.penWidth,
        }
      : null;

  const selectedItem = ink.selectedId ? pageItems.find((i) => i.id === ink.selectedId) : undefined;
  const outline = selectedItem ? boundsOf(selectedItem) : null;

  const cursor =
    ink.tool === "text" || ink.tool === "math"
      ? "text"
      : ink.tool === "eraser"
        ? "cell"
        : ink.tool === "select"
          ? "default"
          : "crosshair";

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        border: `1px solid ${STUDIO.chromeBorder}`,
        borderRadius: "8px",
        overflow: "hidden",
        background: STUDIO.chrome,
        boxShadow: "0 18px 40px -18px rgba(0,0,0,0.6)",
      }}
    >
      {showTools ? (
        <OneNoteRibbon
          ink={ink}
          dispatch={dispatch}
          page={selected}
          zoom={zoom}
          onZoom={(z) => {
            userZoomedRef.current = true;
            setZoom(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z)));
          }}
          showPages={showPages}
          onTogglePages={() => setShowPages((v) => !v)}
          canUndo={ink.past.length > 0}
          canRedo={ink.future.length > 0}
          pageInkCount={pageInkCount}
        />
      ) : null}

      <div style={{ display: "flex", minHeight: "560px", height: "calc(100vh - 118px)" }}>
        {showPages ? (
          <div style={{ width: "210px", flexShrink: 0, borderRight: "1px solid #d2d0ce", minHeight: 0 }}>
            <OneNotePageList pages={pages} selected={selected} onSelect={onSelect} label={pagesLabel} onAddPage={onAddPage} />
          </div>
        ) : null}

        <div
          ref={scrollRef}
          className="board-scroll"
          onWheel={(e) => {
            if (e.deltaY < -8 && activePen) {
              userScrollPauseUntilRef.current = Date.now() + 5000;
            }
          }}
          style={{
            flex: 1,
            minWidth: 0,
            overflow: "auto",
            position: "relative",
            background: STUDIO.paper,
            // Ruled lines every 32px and a red margin, as on notebook paper. "local" keeps them scrolling with the content.
            backgroundImage:
              "linear-gradient(to right, transparent 44px, #e9b5a8 44px, #e9b5a8 45px, transparent 45px), " +
              "repeating-linear-gradient(to bottom, transparent 0, transparent 31px, #e6dfd0 31px, #e6dfd0 32px)",
            backgroundAttachment: "local",
          }}
        >
          <div style={{ width: `${zoom}%`, margin: "6px auto 24px", position: "relative", transition: "width 420ms ease" }}>
            {children ?? <div style={{ width: "100%", aspectRatio: `${BOARD_W} / ${sheetHeight}` }} />}

            {/* Ink layer, in the board's endless 1600 x sheetHeight coordinates */}
            <svg
              ref={overlayRef}
              viewBox={`0 0 ${BOARD_W} ${sheetHeight}`}
              preserveAspectRatio="xMidYMid meet"
              onMouseDown={(e) => e.preventDefault()} // keep focus in the text box and avoid text selection on drag
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={finishGesture}
              onPointerLeave={finishGesture}
              aria-label="Student ink"
              style={{ position: "absolute", inset: 0, width: "100%", height: "100%", cursor, touchAction: "none" }}
            >
              <defs>
                <WobbleFilter id="ink-wobble" />
              </defs>

              {/* Subtle OneNote page date & time stamp above first margin rule */}
              {pageTimestamp ? (
                <g pointerEvents="none" opacity={0.78}>
                  <line x1={76} y1={28} x2={416} y2={28} stroke="#e1dfdd" strokeWidth={1.2} />
                  <text
                    x={76}
                    y={48}
                    fill="#605e5c"
                    fontSize={16}
                    fontFamily="'Plus Jakarta Sans', system-ui, -apple-system, sans-serif"
                  >
                    {pageTimestamp}
                  </text>
                </g>
              ) : null}

              {renderedInk}
              {previewShape ? renderInkItem(previewShape, measure, 1).node : null}

              {/* Live moving stylus pen nib while the AI tutor writes by hand */}
              {activePen ? (
                <g
                  className="onenote-active-pen"
                  transform={`translate(${activePen.tip[0].toFixed(1)}, ${activePen.tip[1].toFixed(1)}) rotate(-36)`}
                  pointerEvents="none"
                >
                  <circle cx={0} cy={0} r={2.8} fill={activePen.color} opacity={0.9} />
                  <polygon points="0,0 5,-14 -5,-14" fill="#334155" />
                  <rect x={-5} y={-44} width={10} height={30} rx={3} fill="#1e293b" stroke="#94a3b8" strokeWidth={1} />
                  <rect x={-5} y={-20} width={10} height={4} fill={activePen.color} />
                </g>
              ) : null}

              {outline ? (
                <rect
                  x={outline.left - 6}
                  y={outline.top - 6}
                  width={outline.right - outline.left + 12}
                  height={outline.bottom - outline.top + 12}
                  fill="none"
                  stroke={STUDIO.paperAccent}
                  strokeWidth={2}
                  strokeDasharray="8 6"
                  pointerEvents="none"
                />
              ) : null}
              {pendingText ? <circle cx={pendingText[0]} cy={pendingText[1]} r={6} fill={ink.textColor} opacity={0.4} /> : null}
              {pendingMath ? <circle cx={pendingMath[0]} cy={pendingMath[1]} r={6} fill={STUDIO.paperAccent} opacity={0.45} /> : null}
            </svg>

            {pendingText ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  commitText();
                }}
                style={{
                  position: "absolute",
                  left: `${(pendingText[0] / BOARD_W) * 100}%`,
                  top: `${(pendingText[1] / sheetHeight) * 100}%`,
                  transform: "translateY(-4px)",
                }}
              >
                <input
                  ref={(el) => {
                    inputRef.current = el;
                    el?.focus();
                  }}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onBlur={commitText}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      setPendingText(null);
                      setDraft("");
                    }
                  }}
                  placeholder="type, then Enter"
                  aria-label="Text to write on the board"
                  style={{
                    background: "rgba(251, 248, 241, 0.94)",
                    border: `1px solid ${ink.textColor}`,
                    borderRadius: 6,
                    padding: "2px 8px",
                    color: ink.textColor,
                    fontFamily: FONT,
                    fontSize: Math.max(14, ink.textSize * 0.6),
                    fontWeight: ink.textBold ? 700 : 500,
                    minWidth: 180,
                  }}
                />
              </form>
            ) : null}

            {pendingMath ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  commitMath();
                }}
                style={{
                  position: "absolute",
                  left: `${(pendingMath[0] / BOARD_W) * 100}%`,
                  top: `${(pendingMath[1] / sheetHeight) * 100}%`,
                  background: STUDIO.paper,
                  border: `1px solid ${STUDIO.paperAccent}`,
                  borderRadius: 8,
                  padding: "6px 10px",
                  boxShadow: "0 6px 18px rgba(0,0,0,0.14)",
                  zIndex: 10,
                  minWidth: 260,
                }}
              >
                <input
                  ref={(el) => {
                    mathInputRef.current = el;
                    el?.focus();
                  }}
                  value={mathDraft}
                  onChange={(e) => setMathDraft(e.target.value)}
                  onBlur={commitMath}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      setPendingMath(null);
                      setMathDraft("");
                    }
                  }}
                  placeholder="LaTeX e.g. \frac{a+b}{2}, Enter"
                  aria-label="LaTeX formula to write on the board"
                  style={{
                    width: "100%",
                    background: STUDIO.paper,
                    border: `1px solid ${STUDIO.paperRule}`,
                    borderRadius: 4,
                    padding: "4px 8px",
                    color: STUDIO.paperText,
                    fontFamily: "monospace",
                    fontSize: 13,
                  }}
                />
                {mathDraft.trim() ? (() => {
                  const previewLayout = layoutLatex(mathDraft.trim().replace(/^\$+|\$+$/g, ""), 24, measure);
                  const pw = Math.max(60, Math.min(360, previewLayout.width + 16));
                  const ph = Math.max(36, previewLayout.ascent + previewLayout.descent + 12);
                  return (
                    <svg width={pw} height={ph} viewBox={`0 0 ${pw} ${ph}`} style={{ display: "block", marginTop: 6 }}>
                      <g transform={`translate(4, ${previewLayout.ascent + 4})`}>
                        {previewLayout.glyphs.map((g, idx) => (
                          <text key={idx} x={g.x} y={g.y} fontFamily={FONT} fontSize={g.size} fontWeight={600} fill={ink.textColor}>
                            {g.text}
                          </text>
                        ))}
                        {previewLayout.strokes.map((s, idx) => (
                          <line key={idx} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={ink.textColor} strokeWidth={2} strokeLinecap="round" />
                        ))}
                      </g>
                    </svg>
                  );
                })() : null}
              </form>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
