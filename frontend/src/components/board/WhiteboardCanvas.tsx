/**
 * WhiteboardCanvas: draws placed lesson elements on a white 1600x900 board.
 *
 * Earlier steps on the current page stay visible. The current step reveals one element
 * at a time, so the board looks like a teacher writing as they speak. Math is rendered
 * with KaTeX inside SVG foreignObject blocks.
 */

"use client";

import React from "react";
import katex from "katex";
import "katex/dist/katex.min.css";
import { BOARD, BoardPage, PlacedElement, textHeight } from "@/lib/whiteboardLayout";

export interface WhiteboardCanvasProps {
  page: BoardPage | null;
  currentBeatStart: number;
  currentBeatCount: number;
  revealed: number;
}

const INK = "#0f172a";
const ACCENT = "#0f766e";
const FADE_MS = 380;

function isVisible(index: number, start: number, count: number, revealed: number): boolean {
  if (index < start) return true; // earlier steps on this page stay on the board
  if (index >= start + count) return false;
  return index - start < revealed; // current step reveals in order
}

function elementHeight(el: PlacedElement): number {
  if (el.kind === "text") return textHeight(el.lines.length, el.size);
  if (el.kind === "latex") return el.h;
  return 34;
}

function renderElement(el: PlacedElement, visible: boolean): React.ReactNode {
  const style: React.CSSProperties = {
    opacity: visible ? 1 : 0,
    transition: `opacity ${FADE_MS}ms ease-out`,
  };

  if (el.kind === "text") {
    const lh = el.size * 1.32;
    return (
      <g key={el.id} style={style}>
        <text
          x={el.x}
          y={el.y}
          fontFamily="'Segoe UI', system-ui, -apple-system, sans-serif"
          fontSize={el.size}
          fontWeight={el.bold ? 700 : 500}
          fill={el.color}
          dominantBaseline="hanging"
        >
          {el.lines.map((line, i) => (
            <tspan key={i} x={el.x} dy={i === 0 ? 0 : lh}>
              {line}
            </tspan>
          ))}
        </text>
      </g>
    );
  }

  if (el.kind === "latex") {
    let html = "";
    try {
      html = katex.renderToString(el.latex, { displayMode: true, throwOnError: false });
    } catch {
      html = "";
    }
    return (
      <g key={el.id} style={style}>
        <foreignObject x={el.x} y={el.y} width={el.w} height={el.h}>
          <div
            // eslint-disable-next-line react/no-danger
            dangerouslySetInnerHTML={{ __html: html || `<span style="color:#b91c1c">${escapeHtml(el.latex)}</span>` }}
            style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: INK, fontSize: el.h / 3.2 }}
          />
        </foreignObject>
      </g>
    );
  }

  return (
    <g key={el.id} style={style}>
      <line
        x1={el.x}
        y1={el.y}
        x2={el.x}
        y2={el.y + el.length}
        stroke={ACCENT}
        strokeWidth={4}
        strokeLinecap="round"
        markerEnd="url(#wb-arrowhead)"
      />
    </g>
  );
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
}

export function WhiteboardCanvas({ page, currentBeatStart, currentBeatCount, revealed }: WhiteboardCanvasProps) {
  const elements = page?.elements ?? [];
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
          <pattern id="wb-grid" width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#f1f5f9" strokeWidth="1" />
          </pattern>
          <marker id="wb-arrowhead" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto">
            <path d="M0,0 L10,5 L0,10 z" fill={ACCENT} />
          </marker>
        </defs>
        <rect width={BOARD.W} height={BOARD.H} fill="#ffffff" />
        <rect width={BOARD.W} height={BOARD.H} fill="url(#wb-grid)" />
        {elements.map((el, i) => renderElement(el, isVisible(i, currentBeatStart, currentBeatCount, revealed)))}
      </svg>
    </div>
  );
}
