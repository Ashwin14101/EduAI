/**
 * WhiteboardCanvas: draws placed lesson elements on a white 1600x900 board.
 *
 * Earlier steps on the current page stay visible. The current step is written one character
 * at a time, with a pencil at the pen point, so it looks like a teacher writing as they speak.
 * Math is rendered with KaTeX inside SVG foreignObject blocks.
 *
 * `revealed` counts writing units: one per character of text, a few for a formula or arrow.
 * `beatUnits` gives the total for the current step.
 */

"use client";

import React from "react";
import katex from "katex";
import "katex/dist/katex.min.css";
import { BOARD, BoardPage, PlacedElement } from "@/lib/whiteboardLayout";
import { WobbleFilter, glyphRotations } from "@/components/board/handwriting";

export interface WhiteboardCanvasProps {
  page: BoardPage | null;
  currentBeatStart: number;
  currentBeatCount: number;
  revealed: number;
}

type TextEl = Extract<PlacedElement, { kind: "text" }>;

const INK = "#3d3d3d";
const ACCENT = "#3d3d3d";
const PEN_INK = "#1e3a8a";
const FONT = "Caveat, 'Segoe Print', 'Comic Sans MS', cursive";
const LATEX_UNITS = 6;
const ARROW_UNITS = 2;

/** Writing units for one element: one per character of text. */
export function elementUnits(el: PlacedElement): number {
  if (el.kind === "text") return Math.max(1, el.lines.reduce((n, line) => n + line.length, 0));
  if (el.kind === "latex") return LATEX_UNITS;
  return ARROW_UNITS;
}

/** Total writing units for the current step on a page. */
export function beatUnits(page: BoardPage | null, start: number, count: number): number {
  if (!page) return 0;
  let total = 0;
  for (let i = start; i < start + count && i < page.elements.length; i++) total += elementUnits(page.elements[i]);
  return total;
}

/** The first `n` characters of a text element, line by line. */
function visibleLines(el: TextEl, n: number): string[] {
  const out: string[] = [];
  let left = n;
  for (const line of el.lines) {
    if (left <= 0) break;
    if (line.length <= left) {
      out.push(line);
      left -= line.length;
    } else {
      out.push(line.slice(0, left));
      left = 0;
    }
  }
  return out;
}

let measureCtx: CanvasRenderingContext2D | null | undefined;
function measureText(text: string, size: number): number {
  if (measureCtx === undefined) {
    measureCtx = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  }
  if (!measureCtx) return text.length * size * 0.5;
  measureCtx.font = `${size}px ${FONT}`;
  return measureCtx.measureText(text).width;
}

/** Where the pen is after `local` units of a text element: the end of the last visible character. */
function penAfterText(el: TextEl, local: number): { x: number; y: number } {
  const shown = visibleLines(el, local);
  const lh = el.size * 1.22;
  const lastIndex = Math.max(0, shown.length - 1);
  const lastLine = shown[lastIndex] ?? "";
  return { x: el.x + measureText(lastLine, el.size), y: el.y + lastIndex * lh + el.size * 0.55 };
}

function renderElement(el: PlacedElement, local: number): React.ReactNode {
  const units = elementUnits(el);
  if (local <= 0) return null;

  if (el.kind === "text") {
    const lh = el.size * 1.22;
    const shown = local >= units ? el.lines : visibleLines(el, local);
    // Each character is tilted a little, and the edges wobble, so the lesson reads as written by hand.
    const shownChars = shown.reduce((n, line) => n + line.length, 0);
    return (
      <g key={el.id}>
        <text
          x={el.x}
          y={el.y}
          fontFamily={FONT}
          fontSize={el.size}
          fontWeight={el.bold ? 700 : 600}
          fill={el.color}
          rotate={glyphRotations(el.id, shownChars)}
          filter="url(#wb-wobble)"
          dominantBaseline="hanging"
        >
          {shown.map((line, i) => (
            <tspan key={i} x={el.x} dy={i === 0 ? 0 : lh}>
              {line}
            </tspan>
          ))}
        </text>
      </g>
    );
  }

  if (local < units) return null; // a formula or arrow appears once it is finished

  if (el.kind === "latex") {
    let html = "";
    try {
      html = katex.renderToString(el.latex, { displayMode: true, throwOnError: false });
    } catch {
      html = "";
    }
    const fontPx = Math.min(34, Math.max(20, el.h / 2.6));
    return (
      <g key={el.id}>
        <foreignObject x={el.x} y={el.y} width={el.w} height={el.h + 16}>
          <div
            dangerouslySetInnerHTML={{ __html: html || `<span style="color:#b91c1c">${escapeHtml(el.latex)}</span>` }}
            style={{
              width: "100%",
              height: "100%",
              display: "flex",
              alignItems: "center",
              justifyContent: "flex-start",
              paddingLeft: "12px",
              color: INK,
              fontSize: fontPx,
              overflow: "visible",
            }}
          />
        </foreignObject>
      </g>
    );
  }

  return (
    <g key={el.id}>
      <line x1={el.x} y1={el.y} x2={el.x} y2={el.y + el.length} stroke={ACCENT} strokeWidth={4} strokeLinecap="round" markerEnd="url(#wb-arrowhead)" />
    </g>
  );
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
}

/** Where the pen tip sits while `local` of an element's units are written. */
function penFor(el: PlacedElement, local: number): { x: number; y: number } {
  if (el.kind === "text") return penAfterText(el, local);
  if (el.kind === "latex") return { x: el.x, y: el.y + el.h / 2 };
  return { x: el.x, y: el.y };
}

export function WhiteboardCanvas({ page, currentBeatStart, currentBeatCount, revealed }: WhiteboardCanvasProps) {
  const elements = page?.elements ?? [];

  // Walk the elements in order. Earlier steps are complete; the current step gets `revealed` units.
  const shapes: React.ReactNode[] = [];
  let remaining = Math.max(0, revealed);
  let penAt: { x: number; y: number } | null = null;
  let lastDone: { x: number; y: number } | null = null; // where the pencil rests between two elements
  for (let i = 0; i < elements.length; i++) {
    const el = elements[i];
    if (i < currentBeatStart) {
      shapes.push(renderElement(el, elementUnits(el)));
      continue;
    }
    if (i >= currentBeatStart + currentBeatCount) break;
    const units = elementUnits(el);
    const local = Math.min(units, remaining);
    remaining -= local;
    if (local <= 0) {
      penAt = lastDone; // the next element has not started yet: keep the pencil at the last finished one
      break;
    }
    shapes.push(renderElement(el, local));
    if (local < units) {
      penAt = penFor(el, local);
      break; // the pencil is still on this element
    }
    lastDone = penFor(el, units);
  }

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        aspectRatio: "16 / 9",
        background: "#ffffff",
        borderRadius: "12px",
        boxShadow: "inset 0 0 0 1px #cbd5e1, 0 8px 24px rgba(0,0,0,0.35)",
        overflow: "hidden",
      }}
    >
      <svg viewBox={`0 0 ${BOARD.W} ${BOARD.H}`} width="100%" height="100%" role="img" aria-label="Whiteboard lesson">
        <defs>
          <WobbleFilter id="wb-wobble" />
          <pattern id="wb-grid" width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#f1f5f9" strokeWidth="1" />
          </pattern>
          <marker id="wb-arrowhead" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto">
            <path d="M0,0 L10,5 L0,10 z" fill={ACCENT} />
          </marker>
        </defs>
        <rect width={BOARD.W} height={BOARD.H} fill="#ffffff" />
        <rect width={BOARD.W} height={BOARD.H} fill="url(#wb-grid)" />
        {shapes}
        {penAt ? (
          // Pencil drawn with its tip at the writing point (0,0) and its body up and to the left.
          <g transform={`translate(${penAt.x} ${penAt.y}) rotate(38) scale(0.6)`} aria-hidden="true">
            <rect x={-88} y={-8} width={72} height={16} rx={5} fill="#fbbf24" stroke="#92400e" strokeWidth={2} />
            <polygon points="-16,-8 0,0 -16,8" fill="#fde68a" stroke="#92400e" strokeWidth={2} />
            <polygon points="-3,-2.5 0,0 -3,2.5" fill={PEN_INK} />
          </g>
        ) : null}
      </svg>
    </div>
  );
}
