/**
 * OneNoteBoard: the OneNote-style frame around a lesson board.
 *
 * It provides the ribbon toolbar, a page list on the left, and a sheet of ruled paper with zoom.
 * The lesson board itself is passed as children. The student's ink (pen, highlighter, eraser and
 * typed notes) is drawn on top of the board in the board's own 1600 x 900 coordinates, so it
 * stays put when the window is resized or zoomed.
 */

"use client";

import React, { useEffect, useReducer, useRef, useState } from "react";
import { OneNotePage, OneNotePageList } from "@/components/onenote/OneNotePageList";
import { OneNoteRibbon, ZOOM_MAX, ZOOM_MIN, ZOOM_STEP } from "@/components/onenote/OneNoteRibbon";
import {
  BOARD_H,
  BOARD_W,
  HIGHLIGHT_COLOR,
  InkItem,
  eraseAt,
  initialInk,
  inkReducer,
} from "@/components/onenote/inkStore";

const FONT = "Caveat, 'Segoe Print', 'Comic Sans MS', cursive";
const ERASER_RADIUS = 14;
const HIGHLIGHT_WIDTH = 22;
const HIGHLIGHT_OPACITY = 0.35;

export interface OneNoteBoardProps {
  pages: OneNotePage[];
  selected: number;
  onSelect: (index: number) => void;
  pagesLabel: string;
  children: React.ReactNode;
}

type Point = [number, number];

function pathFor(points: Point[]): string {
  return points.map((p, i) => `${i === 0 ? "M" : "L"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
}

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
}

export function OneNoteBoard({ pages, selected, onSelect, pagesLabel, children }: OneNoteBoardProps) {
  const [ink, dispatch] = useReducer(inkReducer, initialInk);
  const [zoom, setZoom] = useState(100);
  const [showPages, setShowPages] = useState(true);
  const [drawing, setDrawing] = useState<Point[] | null>(null);
  const [live, setLive] = useState<InkItem[] | null>(null); // the eraser's in-progress result
  const [pendingText, setPendingText] = useState<Point | null>(null);
  const [draft, setDraft] = useState("");
  const overlayRef = useRef<SVGSVGElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const erasing = useRef(false);

  // Focus the text box after the press has finished, so the browser's focus change on
  // mouse-down does not close it straight away.
  useEffect(() => {
    if (!pendingText) return;
    const id = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, [pendingText]);

  // Ctrl+Z / Ctrl+Y (and Ctrl+Shift+Z) for undo and redo, as in OneNote. Ignored while typing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || isTyping(e.target)) return;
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

  const liveItems = live ?? ink.items;

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const p = toBoard(e.clientX, e.clientY);
    if (!p) return;
    if (ink.tool === "pen" || ink.tool === "highlighter") {
      setDrawing([p]);
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } else if (ink.tool === "eraser") {
      erasing.current = true;
      setLive(eraseAt(ink.items, p[0], p[1], ERASER_RADIUS));
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } else if (ink.tool === "text") {
      setPendingText(p);
      setDraft("");
    }
  };

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const p = toBoard(e.clientX, e.clientY);
    if (!p) return;
    if (drawing) setDrawing((prev) => (prev ? [...prev, p] : prev));
    if (erasing.current) setLive((prev) => eraseAt(prev ?? ink.items, p[0], p[1], ERASER_RADIUS));
  };

  const onPointerUp = () => {
    if (drawing && drawing.length > 1) {
      const highlight = ink.tool === "highlighter";
      dispatch({
        type: "add",
        item: {
          kind: "stroke",
          points: drawing,
          color: highlight ? HIGHLIGHT_COLOR : ink.penColor,
          width: highlight ? HIGHLIGHT_WIDTH : ink.penWidth,
          highlight,
        },
      });
    }
    if (erasing.current && live && live.length !== ink.items.length) {
      dispatch({ type: "replaceItems", items: live });
    }
    erasing.current = false;
    setLive(null);
    setDrawing(null);
  };

  const commitText = () => {
    const text = draft.trim();
    if (pendingText && text) {
      dispatch({
        type: "add",
        item: {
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

  const drawingActive = ink.tool !== "select";
  const shownDrawing = drawing && drawing.length > 1 ? drawing : null;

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
        zoom={zoom}
        onZoom={(z) => setZoom(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z)))}
        showPages={showPages}
        onTogglePages={() => setShowPages((v) => !v)}
        canUndo={ink.past.length > 0}
        canRedo={ink.future.length > 0}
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

            {/* Ink layer: receives pointer input only when a drawing tool is selected */}
            <svg
              ref={overlayRef}
              viewBox={`0 0 ${BOARD_W} ${BOARD_H}`}
              preserveAspectRatio="xMidYMid meet"
              onMouseDown={(e) => {
                if (drawingActive) e.preventDefault(); // keep focus in the text box while placing text
              }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerLeave={onPointerUp}
              aria-label="Student ink"
              style={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                pointerEvents: drawingActive ? "auto" : "none",
                cursor: ink.tool === "text" ? "text" : ink.tool === "eraser" ? "cell" : drawingActive ? "crosshair" : "default",
                touchAction: "none",
              }}
            >
              {liveItems.map((item, i) =>
                item.kind === "stroke" ? (
                  <path
                    key={i}
                    d={pathFor(item.points)}
                    fill="none"
                    stroke={item.color}
                    strokeWidth={item.width}
                    strokeOpacity={item.highlight ? HIGHLIGHT_OPACITY : 1}
                    strokeLinecap={item.highlight ? "butt" : "round"}
                    strokeLinejoin="round"
                  />
                ) : (
                  <text
                    key={i}
                    x={item.x}
                    y={item.y}
                    fontFamily={FONT}
                    fontSize={item.size}
                    fontWeight={item.bold ? 700 : 500}
                    fill={item.color}
                    dominantBaseline="hanging"
                  >
                    {item.text}
                  </text>
                )
              )}
              {shownDrawing ? (
                <path
                  d={pathFor(shownDrawing)}
                  fill="none"
                  stroke={ink.tool === "highlighter" ? HIGHLIGHT_COLOR : ink.penColor}
                  strokeWidth={ink.tool === "highlighter" ? HIGHLIGHT_WIDTH : ink.penWidth}
                  strokeOpacity={ink.tool === "highlighter" ? HIGHLIGHT_OPACITY : 1}
                  strokeLinecap={ink.tool === "highlighter" ? "butt" : "round"}
                  strokeLinejoin="round"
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
