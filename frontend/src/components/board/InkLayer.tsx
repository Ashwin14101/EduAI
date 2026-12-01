/**
 * InkLayer: lets the student draw with a pencil and write text on top of a board.
 *
 * It wraps a board that uses a 1600x900 coordinate space. Strokes and text are stored in
 * that same space, so they stay in place when the window is resized. Undo removes the last
 * stroke or text. Clear removes everything the student added (the tutor's writing is kept).
 */

"use client";

import React, { useEffect, useRef, useState } from "react";
import { Eraser, Pencil, Type, Undo2 } from "lucide-react";

const BOARD_W = 1600;
const BOARD_H = 900;
const INK = "#1e3a8a";
const FONT = "Caveat, 'Segoe Print', 'Comic Sans MS', cursive";

type Tool = "none" | "pencil" | "text";
type Item = { kind: "stroke"; points: [number, number][] } | { kind: "text"; x: number; y: number; text: string };

export function InkLayer({ children }: { children: React.ReactNode }) {
  const [tool, setTool] = useState<Tool>("none");
  const [items, setItems] = useState<Item[]>([]);
  const [drawing, setDrawing] = useState<[number, number][] | null>(null);
  const [pendingText, setPendingText] = useState<{ x: number; y: number } | null>(null);
  const [draft, setDraft] = useState("");
  const overlayRef = useRef<SVGSVGElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Focus the text box after the press has finished, so the browser's own focus change
  // on mouse-down does not close it straight away.
  useEffect(() => {
    if (!pendingText) return;
    const id = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, [pendingText]);

  const toBoard = (clientX: number, clientY: number): [number, number] | null => {
    const svg = overlayRef.current;
    if (!svg) return null;
    const ctm = svg.getScreenCTM();
    if (!ctm) return null;
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const p = pt.matrixTransform(ctm.inverse());
    return [Math.max(0, Math.min(BOARD_W, p.x)), Math.max(0, Math.min(BOARD_H, p.y))];
  };

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (tool === "pencil") {
      const p = toBoard(e.clientX, e.clientY);
      if (p) setDrawing([p]);
      (e.target as Element).setPointerCapture?.(e.pointerId);
    } else if (tool === "text") {
      const p = toBoard(e.clientX, e.clientY);
      if (p) {
        setPendingText({ x: p[0], y: p[1] });
        setDraft("");
      }
    }
  };

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (tool !== "pencil" || !drawing) return;
    const p = toBoard(e.clientX, e.clientY);
    if (p) setDrawing((prev) => (prev ? [...prev, p] : prev));
  };

  const onPointerUp = () => {
    if (tool === "pencil" && drawing && drawing.length > 1) {
      setItems((prev) => [...prev, { kind: "stroke", points: drawing }]);
    }
    setDrawing(null);
  };

  const commitText = () => {
    const text = draft.trim();
    if (pendingText && text) {
      setItems((prev) => [...prev, { kind: "text", x: pendingText.x, y: pendingText.y, text: text.slice(0, 80) }]);
    }
    setPendingText(null);
    setDraft("");
  };

  const pathFor = (points: [number, number][]) =>
    points.map((p, i) => `${i === 0 ? "M" : "L"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");

  const toolButton = (id: Tool, label: string, icon: React.ReactNode) => (
    <button
      key={id}
      type="button"
      onClick={() => setTool((t) => (t === id ? "none" : id))}
      aria-pressed={tool === id}
      className={tool === id ? "btn btn-primary" : "btn"}
      style={{ padding: "6px 10px", fontSize: "0.8rem" }}
    >
      {icon} {label}
    </button>
  );

  return (
    <div style={{ position: "relative", width: "100%" }}>
      {children}

      {/* Drawing layer: receives pointer input only when a tool is selected */}
      <svg
        ref={overlayRef}
        viewBox={`0 0 ${BOARD_W} ${BOARD_H}`}
        preserveAspectRatio="xMidYMid meet"
        onMouseDown={(e) => {
          // Stop the browser moving focus away from the text box while the student draws or places text.
          if (tool !== "none") e.preventDefault();
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={onPointerUp}
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          pointerEvents: tool === "none" ? "none" : "auto",
          cursor: tool === "pencil" ? "crosshair" : tool === "text" ? "text" : "default",
          touchAction: "none",
        }}
        aria-label="Student ink"
      >
        {items.map((item, i) =>
          item.kind === "stroke" ? (
            <path
              key={i}
              d={pathFor(item.points)}
              fill="none"
              stroke={INK}
              strokeWidth={4}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : (
            <text key={i} x={item.x} y={item.y} fontFamily={FONT} fontSize={38} fill={INK} dominantBaseline="hanging">
              {item.text}
            </text>
          )
        )}
        {drawing && drawing.length > 1 ? (
          <path d={pathFor(drawing)} fill="none" stroke={INK} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
        ) : null}
        {pendingText ? (
          <circle cx={pendingText.x} cy={pendingText.y} r={6} fill={INK} opacity={0.4} />
        ) : null}
      </svg>

      {pendingText ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            commitText();
          }}
          style={{
            position: "absolute",
            left: `${(pendingText.x / BOARD_W) * 100}%`,
            top: `${(pendingText.y / BOARD_H) * 100}%`,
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
            style={{ background: "#ffffffee", border: `1px solid ${INK}`, borderRadius: 6, padding: "2px 8px", color: INK, fontFamily: FONT, fontSize: 22, minWidth: 180 }}
          />
        </form>
      ) : null}

      <div
        style={{
          position: "absolute",
          left: 10,
          bottom: 10,
          display: "flex",
          gap: 6,
          flexWrap: "wrap",
          padding: 6,
          borderRadius: 12,
          background: "rgba(15, 23, 42, 0.88)",
          boxShadow: "0 6px 18px rgba(0,0,0,0.25)",
        }}
      >
        {toolButton("pencil", "Pencil", <Pencil size={13} />)}
        {toolButton("text", "Write", <Type size={13} />)}
        <button
          type="button"
          className="btn"
          style={{ padding: "6px 10px", fontSize: "0.8rem" }}
          disabled={items.length === 0}
          onClick={() => setItems((prev) => prev.slice(0, -1))}
        >
          <Undo2 size={13} /> Undo
        </button>
        <button
          type="button"
          className="btn"
          style={{ padding: "6px 10px", fontSize: "0.8rem" }}
          disabled={items.length === 0}
          onClick={() => setItems([])}
        >
          <Eraser size={13} /> Clear ink
        </button>
      </div>
    </div>
  );
}
