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
import { WobbleFilter, glyphRotations } from "@/components/board/handwriting";
import { installBoardBridge, setActiveBoard } from "@/components/onenote/boardRegistry";
import {
  BOARD_H,
  BOARD_W,
  HIGHLIGHT_COLOR,
  HIGHLIGHT_WIDTH,
  InkItem,
  ShapeKind,
  boundsOf,
  eraseAt,
  hitTest,
  initialInk,
  inkReducer,
  moveItem,
  newInkId,
} from "@/components/onenote/inkStore";

const FONT = "Caveat, 'Segoe Print', 'Comic Sans MS', cursive";
const ERASER_RADIUS = 14;
const SELECT_RADIUS = 6;
const HIGHLIGHT_OPACITY = 0.35;
const MIN_SHAPE_LENGTH = 4;

export interface OneNoteBoardProps {
  pages: OneNotePage[];
  selected: number;
  onSelect: (index: number) => void;
  pagesLabel: string;
  children: React.ReactNode;
}

type Point = [number, number];

type Gesture =
  | { kind: "stroke"; points: Point[] }
  | { kind: "shape"; shape: ShapeKind; start: Point; end: Point }
  | { kind: "erase" }
  | { kind: "move"; id: string; start: Point; delta: Point };

function pathFor(points: Point[]): string {
  return points.map((p, i) => `${i === 0 ? "M" : "L"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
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

function renderInk(item: InkItem): React.ReactNode {
  const key = item.id;
  if (item.kind === "stroke") {
    return (
      <path
        key={key}
        d={pathFor(item.points)}
        fill="none"
        stroke={item.color}
        strokeWidth={item.width}
        strokeOpacity={item.highlight ? HIGHLIGHT_OPACITY : 1}
        strokeLinecap={item.highlight ? "butt" : "round"}
        strokeLinejoin="round"
      />
    );
  }
  if (item.kind === "shape") {
    const common = { stroke: item.color, strokeWidth: item.width, fill: "none", strokeLinecap: "round" as const };
    if (item.shape === "line") return <line key={key} x1={item.x1} y1={item.y1} x2={item.x2} y2={item.y2} {...common} />;
    if (item.shape === "rect") {
      return (
        <rect
          key={key}
          x={Math.min(item.x1, item.x2)}
          y={Math.min(item.y1, item.y2)}
          width={Math.abs(item.x2 - item.x1)}
          height={Math.abs(item.y2 - item.y1)}
          {...common}
        />
      );
    }
    return (
      <ellipse
        key={key}
        cx={(item.x1 + item.x2) / 2}
        cy={(item.y1 + item.y2) / 2}
        rx={Math.abs(item.x2 - item.x1) / 2}
        ry={Math.abs(item.y2 - item.y1) / 2}
        {...common}
      />
    );
  }
  return (
    <text
      key={key}
      x={item.x}
      y={item.y}
      fontFamily={FONT}
      fontSize={item.size}
      fontWeight={item.bold ? 700 : 500}
      fill={item.color}
      rotate={glyphRotations(item.id, item.text.length)}
      filter="url(#ink-wobble)"
      dominantBaseline="hanging"
    >
      {item.text}
    </text>
  );
}

export function OneNoteBoard({ pages, selected, onSelect, pagesLabel, children }: OneNoteBoardProps) {
  const [ink, dispatch] = useReducer(inkReducer, initialInk);
  const [zoom, setZoom] = useState(100);
  const [showPages, setShowPages] = useState(true);
  const [gestureState, setGestureState] = useState<Gesture | null>(null);
  const [liveState, setLiveState] = useState<InkItem[] | null>(null); // the eraser's or mover's in-progress result
  const [pendingText, setPendingText] = useState<Point | null>(null);
  const [draft, setDraft] = useState("");
  const overlayRef = useRef<SVGSVGElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Refs hold the latest values for pointer handlers and tool calls, so they never work from a stale copy.
  const inkRef = useRef(ink);
  const selectedRef = useRef(selected);
  const gestureRef = useRef<Gesture | null>(null);
  const liveRef = useRef<InkItem[] | null>(null);
  const pendingPointRef = useRef<Point | null>(null);
  const frameRef = useRef<number | null>(null);
  inkRef.current = ink;
  selectedRef.current = selected;

  const setGesture = (g: Gesture | null) => {
    gestureRef.current = g;
    setGestureState(g);
  };
  const setLive = (items: InkItem[] | null) => {
    liveRef.current = items;
    setLiveState(items);
  };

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

  // Cancel a pending frame when the board unmounts.
  useEffect(() => () => {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
  }, []);

  const toBoard = (clientX: number, clientY: number): Point | null => {
    const svg = overlayRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return null;
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const p = pt.matrixTransform(ctm.inverse());
    return [Math.max(0, Math.min(BOARD_W, p.x)), Math.max(0, Math.min(BOARD_H, p.y))];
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
      setPendingText(p);
      setDraft("");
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

  const gesture = gestureState;
  const live = liveState;
  const liveItems = live ?? ink.items;
  const pageItems = useMemo(() => liveItems.filter((i) => i.page === selected), [liveItems, selected]);
  const renderedInk = useMemo(() => pageItems.map((item) => renderInk(item)), [pageItems]);
  const pageInkCount = useMemo(() => ink.items.filter((i) => i.page === selected).length, [ink.items, selected]);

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
    ink.tool === "text" ? "text" : ink.tool === "eraser" ? "cell" : ink.tool === "select" ? "default" : "crosshair";

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        border: "1px solid #c8c6c4",
        borderRadius: "8px",
        overflow: "hidden",
        background: "#ffffff",
        boxShadow: "0 2px 10px rgba(0,0,0,0.08)",
      }}
    >
      <OneNoteRibbon
        ink={ink}
        dispatch={dispatch}
        page={selected}
        zoom={zoom}
        onZoom={(z) => setZoom(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z)))}
        showPages={showPages}
        onTogglePages={() => setShowPages((v) => !v)}
        canUndo={ink.past.length > 0}
        canRedo={ink.future.length > 0}
        pageInkCount={pageInkCount}
      />

      <div style={{ display: "flex", minHeight: "480px", height: "min(78vh, 780px)" }}>
        {showPages ? (
          <div style={{ width: "210px", flexShrink: 0, borderRight: "1px solid #d2d0ce", minHeight: 0 }}>
            <OneNotePageList pages={pages} selected={selected} onSelect={onSelect} label={pagesLabel} />
          </div>
        ) : null}

        <div
          style={{
            flex: 1,
            minWidth: 0,
            overflow: "auto",
            position: "relative",
            background: "#ffffff",
            // Ruled lines every 32px and a red margin, as on notebook paper. "local" keeps them scrolling with the content.
            backgroundImage:
              "linear-gradient(to right, transparent 44px, #f4b6b6 44px, #f4b6b6 45px, transparent 45px), " +
              "repeating-linear-gradient(to bottom, transparent 0, transparent 31px, #d6e6f5 31px, #d6e6f5 32px)",
            backgroundAttachment: "local",
          }}
        >
          <div style={{ width: `${zoom}%`, margin: "24px auto 32px", position: "relative" }}>
            {children}

            {/* Ink layer, in the board's own coordinates */}
            <svg
              ref={overlayRef}
              viewBox={`0 0 ${BOARD_W} ${BOARD_H}`}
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
              {renderedInk}
              {previewShape ? renderInk(previewShape) : null}
              {outline ? (
                <rect
                  x={outline.left - 6}
                  y={outline.top - 6}
                  width={outline.right - outline.left + 12}
                  height={outline.bottom - outline.top + 12}
                  fill="none"
                  stroke="#7719aa"
                  strokeWidth={2}
                  strokeDasharray="8 6"
                  pointerEvents="none"
                />
              ) : null}
              {pendingText ? <circle cx={pendingText[0]} cy={pendingText[1]} r={6} fill={ink.textColor} opacity={0.4} /> : null}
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
                  top: `${(pendingText[1] / BOARD_H) * 100}%`,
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
                    background: "#ffffffee",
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
          </div>
        </div>
      </div>
    </div>
  );
}
