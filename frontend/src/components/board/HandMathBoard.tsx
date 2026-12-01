/**
 * HandMathBoard: maths worked on a white board the way a teacher writes it.
 *
 * - Each line is written one character at a time, with a pencil following the pen.
 * - The operation done to get the line (e.g. "−3 both sides") is written in blue ink in
 *   the left margin, after the line.
 * - Fraction bars, root signs and the answer box are drawn as pencil strokes.
 * - A graph is drawn as axes first, then the curve is traced.
 * - Long working moves onto a fresh board page, like wiping a whiteboard.
 */

"use client";

import React, { useEffect, useMemo, useState } from "react";
import { HandLayout, Measure, Stroke, layoutLatex } from "@/lib/handMath";

export interface PlotData {
  points: number[][];
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  label?: string;
}

export interface FigureData {
  kind: "triangle" | "circle";
  points: number[][];
  radius?: number | null;
  labels: string[];
  sides: string[];
}

export interface HandLine {
  kind: "given" | "step" | "answer" | "plot" | "note" | "figure";
  figure?: FigureData;
  latex?: string;
  text?: string;
  op?: string;
  check?: "start" | "verified" | "mismatch" | "unverified";
  plot?: PlotData;
}

const BOARD_W = 1600;
const BOARD_H = 900;
const TOP = 84;
const BOTTOM = 26;
const MARGIN_X = 200; // left margin for the operation notes
const LINE_SIZE = 38;
const TITLE_SIZE = 62;
const NOTE_SIZE = 24;
const LINE_GAP = 12;
const PLOT_H = 250;
const FIG_H = 200;
const WRITE_MS = 55;
const INK = "#111827";
const OP_INK = "#1d4ed8"; // blue pen for annotations
const GREEN = "#15803d";
const RED = "#b91c1c";
const PENCIL = "#94a3b8";
const FONT = "Caveat, 'Segoe Print', 'Comic Sans MS', cursive";

interface Block {
  line: HandLine;
  index: number;
  page: number;
  top: number;
  height: number;
  main: HandLayout;
  opLayout: HandLayout | null;
  x0: number;
}

function makeMeasure(): Measure {
  if (typeof document === "undefined") return (t, s) => t.length * s * 0.5;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  return (text, size) => {
    if (!ctx) return text.length * size * 0.5;
    ctx.font = `${size}px ${FONT}`;
    return ctx.measureText(text).width;
  };
}

const MAX_LINE_W = 1280; // widest working line that fits the board's writing area

function plainLayout(text: string, size: number, measure: Measure): HandLayout {
  return { glyphs: [{ x: 0, y: 0, text, size }], strokes: [], width: measure(text, size), ascent: size * 0.72, descent: size * 0.2 };
}

/** Word-wrap a sentence onto several rows, each no wider than maxW. */
function wrappedLayout(text: string, size: number, measure: Measure, maxW: number): HandLayout {
  const words = text.split(/\s+/).filter(Boolean);
  const rows: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (measure(candidate, size) <= maxW || !current) {
      current = candidate;
    } else {
      rows.push(current);
      current = word;
    }
  }
  if (current) rows.push(current);
  const rowH = size * 1.25;
  const glyphs = rows.map((row, i) => ({ x: 0, y: i * rowH, text: row, size }));
  return {
    glyphs,
    strokes: [],
    width: Math.max(0, ...rows.map((row) => measure(row, size))),
    ascent: size * 0.72,
    descent: size * 0.2 + Math.max(0, rows.length - 1) * rowH,
  };
}

/** A working line at the largest size (down to 60%) that fits the board width. */
function fitLatex(latex: string, size: number, measure: Measure): HandLayout {
  let layout = layoutLatex(latex, size, measure);
  if (layout.width > MAX_LINE_W) {
    const scaled = Math.max(size * 0.6, (size * MAX_LINE_W) / layout.width);
    layout = layoutLatex(latex, scaled, measure);
  }
  return layout;
}

function buildBlocks(lines: HandLine[], measure: Measure): { blocks: Block[]; pages: number } {
  const blocks: Block[] = [];
  let page = 0;
  let y = TOP;
  const available = BOARD_H - BOTTOM;

  lines.forEach((line, index) => {
    if (line.kind === "figure" && line.figure) {
      const height = FIG_H + LINE_GAP;
      if (y + height > available && y > TOP) {
        page += 1;
        y = TOP;
      }
      blocks.push({ line, index, page, top: y, height, main: plainLayout("", LINE_SIZE, measure), opLayout: null, x0: MARGIN_X });
      y += height;
      return;
    }
    if (line.kind === "plot") {
      const height = PLOT_H + LINE_GAP;
      if (y + height > available && y > TOP) {
        page += 1;
        y = TOP;
      }
      blocks.push({ line, index, page, top: y, height, main: plainLayout("", LINE_SIZE, measure), opLayout: null, x0: MARGIN_X });
      y += height;
      return;
    }

    const size = line.kind === "given" ? LINE_SIZE : line.kind === "answer" ? LINE_SIZE + 6 : LINE_SIZE;
    // A reasoning sentence with subscripts or powers is laid out as maths; plain words wrap.
    const reasoning = line.text ?? "";
    const main = line.latex
      ? fitLatex(line.latex, size, measure)
      : /[_^\\]/.test(reasoning)
        ? fitLatex(reasoning, NOTE_SIZE + 10, measure)
        : wrappedLayout(reasoning, NOTE_SIZE + 10, measure, MAX_LINE_W);
    // Margin notes wrap inside the left column, so they never run into the working.
    const opLayout = line.op ? wrappedLayout(line.op, NOTE_SIZE, measure, MARGIN_X - 70) : null;
    const lineHeight = main.ascent + main.descent + LINE_GAP + (line.kind === "answer" ? 24 : 0);

    if (y + lineHeight > available && y > TOP) {
      page += 1;
      y = TOP;
    }
    blocks.push({ line, index, page, top: y, height: lineHeight, main, opLayout, x0: MARGIN_X + 40 });
    y += lineHeight;
  });

  return { blocks, pages: page + 1 };
}

function glyphsOf(block: Block): { glyphs: { x: number; y: number; text: string; size: number; ink: string }[]; strokes: Stroke[] } {
  const baseline = block.top + block.main.ascent + 8;
  const glyphs = block.main.glyphs.map((g) => ({ x: block.x0 + g.x, y: baseline + g.y, text: g.text, size: g.size, ink: INK }));
  const strokes = block.main.strokes.map((s) => ({ x1: block.x0 + s.x1, y1: baseline + s.y1, x2: block.x0 + s.x2, y2: baseline + s.y2 }));
  if (block.opLayout) {
    const opBaseline = block.top + block.main.ascent * 0.8 + 6;
    for (const g of block.opLayout.glyphs) {
      glyphs.push({ x: 30 + g.x, y: opBaseline + g.y, text: g.text, size: NOTE_SIZE, ink: OP_INK });
    }
  }
  return { glyphs, strokes };
}

function plotMap(plot: PlotData, top: number) {
  const X0 = 240;
  const W = 1100;
  const Y0 = top + 20;
  const H = PLOT_H - 60;
  const sx = (x: number) => X0 + ((x - plot.xMin) / (plot.xMax - plot.xMin || 1)) * W;
  const sy = (y: number) => Y0 + H - ((y - plot.yMin) / (plot.yMax - plot.yMin || 1)) * H;
  return { sx, sy, X0, W, Y0, H };
}

/** Draw a triangle or circle with its labels. Strokes trace in when `traced` is true. */
function drawFigure(fig: FigureData, top: number, x0: number, traced: boolean): React.ReactNode {
  const boxX = x0 + 10;
  const boxY = top + 10;
  const boxW = 420;
  const boxH = FIG_H - 30;
  const dash = { pathLength: 1, strokeDasharray: 1, strokeDashoffset: traced ? 0 : 1, style: { transition: "stroke-dashoffset 900ms ease-out" } };
  if (fig.kind === "circle") {
    const r = fig.radius ?? 1;
    const cx = boxX + boxW / 2;
    const cy = boxY + boxH / 2;
    const scale = Math.min(boxW, boxH) / 2 / Math.max(r, 1e-6) * 0.8;
    const pr = r * scale;
    return (
      <g>
        <circle cx={cx} cy={cy} r={pr} fill="none" stroke={INK} strokeWidth={4} {...dash} />
        <line x1={cx} y1={cy} x2={cx + pr} y2={cy} stroke={OP_INK} strokeWidth={3} strokeDasharray="8 6" />
        <circle cx={cx} cy={cy} r={4} fill={INK} />
        {fig.labels[0] ? <text x={cx + 8} y={cy - 8} fontFamily={FONT} fontSize={30} fill={INK}>{fig.labels[0]}</text> : null}
        {fig.sides[0] ? <text x={cx + pr / 2 - 20} y={cy - 12} fontFamily={FONT} fontSize={30} fill={OP_INK}>{fig.sides[0]}</text> : null}
      </g>
    );
  }
  const pts = fig.points;
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = Math.max(maxX - minX, 1e-6);
  const spanY = Math.max(maxY - minY, 1e-6);
  const scale = Math.min(boxW / spanX, boxH / spanY) * 0.78;
  const ox = boxX + (boxW - spanX * scale) / 2;
  const oy = boxY + (boxH - spanY * scale) / 2;
  const mapped = pts.map((p) => [ox + (p[0] - minX) * scale, oy + (maxY - p[1]) * scale] as [number, number]);
  const cxT = mapped.reduce((a, p) => a + p[0], 0) / mapped.length;
  const cyT = mapped.reduce((a, p) => a + p[1], 0) / mapped.length;
  const outward = (p: [number, number], d: number): [number, number] => {
    const vx = p[0] - cxT;
    const vy = p[1] - cyT;
    const len = Math.hypot(vx, vy) || 1;
    return [p[0] + (vx / len) * d, p[1] + (vy / len) * d];
  };
  const d = mapped.map((p, i) => `${i === 0 ? "M" : "L"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ") + " Z";
  return (
    <g>
      <path d={d} fill="none" stroke={INK} strokeWidth={4} strokeLinejoin="round" {...dash} />
      {mapped.map((p, i) => {
        const at = outward(p, 22);
        return fig.labels[i] ? (
          <text key={`v${i}`} x={at[0]} y={at[1]} textAnchor="middle" dominantBaseline="middle" fontFamily={FONT} fontSize={32} fill={INK} fontWeight={600}>
            {fig.labels[i]}
          </text>
        ) : null;
      })}
      {fig.sides.map((label, i) => {
        if (!label || mapped.length < 3) return null;
        const a = mapped[i];
        const b = mapped[(i + 1) % mapped.length];
        const mid: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const at = outward(mid, 18);
        return (
          <text key={`s${i}`} x={at[0]} y={at[1]} textAnchor="middle" dominantBaseline="middle" fontFamily={FONT} fontSize={28} fill={OP_INK}>
            {label}
          </text>
        );
      })}
    </g>
  );
}

export function HandMathBoard({ lines, index }: { lines: HandLine[]; index: number }) {
  const [ready, setReady] = useState(false);
  const [reveal, setReveal] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const done = () => {
      if (!cancelled) setReady(true);
    };
    if (typeof document !== "undefined" && document.fonts) {
      document.fonts.load(`48px Caveat`).then(done, done);
    } else {
      done();
    }
    return () => {
      cancelled = true;
    };
  }, []);

  const measure = useMemo(() => makeMeasure(), []);
  const { blocks, pages } = useMemo(() => (ready ? buildBlocks(lines, measure) : { blocks: [], pages: 1 }), [lines, measure, ready]);

  const activeIndex = Math.min(index, lines.length - 1);
  const activeBlock = blocks.find((b) => b.index === activeIndex) ?? null;
  const currentPage = activeBlock ? activeBlock.page : pages - 1;
  const complete = index >= lines.length;

  // Units to write for the active line: one per glyph, plus a few for strokes and checks.
  const activeGlyphs = activeBlock ? glyphsOf(activeBlock).glyphs.length : 0;
  const activeUnits = activeBlock ? activeGlyphs + (activeBlock.line.kind === "plot" || activeBlock.line.kind === "figure" ? 60 : 4) : 0;

  useEffect(() => {
    setReveal(0);
    if (!activeBlock || complete || activeUnits === 0) return;
    const id = window.setInterval(() => {
      setReveal((r) => {
        if (r >= activeUnits) {
          window.clearInterval(id);
          return r;
        }
        return r + 1;
      });
    }, WRITE_MS);
    return () => window.clearInterval(id);
    // Restart the writing whenever the active line changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, activeBlock?.index, blocks.length, complete]);

  if (!ready) {
    return <div style={{ width: "100%", aspectRatio: "16 / 9", background: "#fff", borderRadius: 12 }} />;
  }

  const visibleBlocks = blocks.filter((b) => b.page === currentPage);
  let pencil: { x: number; y: number } | null = null;

  return (
    <div style={{ position: "relative", width: "100%", aspectRatio: "16 / 9", background: "#ffffff", borderRadius: 12, boxShadow: "inset 0 0 0 1px #cbd5e1, 0 8px 24px rgba(0,0,0,0.35)", overflow: "hidden" }}>
      <svg viewBox={`0 0 ${BOARD_W} ${BOARD_H}`} width="100%" height="100%" role="img" aria-label="Hand-written working">
        <defs>
          <pattern id="hm-grid" width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#eef2f7" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width={BOARD_W} height={BOARD_H} fill="#ffffff" />
        <rect width={BOARD_W} height={BOARD_H} fill="url(#hm-grid)" />
        <line x1={MARGIN_X - 30} y1={TOP - 40} x2={MARGIN_X - 30} y2={BOARD_H - 40} stroke="#fca5a5" strokeWidth={2} />

        {visibleBlocks.map((block) => {
          const isActive = activeBlock !== null && block.index === activeBlock.index;
          const isDone = block.index < activeIndex || complete;
          const shown = isDone || (isActive && reveal > 0);
          if (!shown) return null;
          const { glyphs, strokes } = glyphsOf(block);
          const total = glyphs.length;
          const visibleCount = isDone ? total : Math.min(total, reveal);
          const strokeProgress = isDone ? 1 : Math.min(1, Math.max(0, (reveal - total) / 4));

          if (block.line.kind === "figure" && block.line.figure) {
            const drawn = isDone || (isActive && reveal > 0);
            return (
              <g key={`fig-${block.index}`} style={{ opacity: drawn ? 1 : 0, transition: "opacity 300ms" }}>
                {drawFigure(block.line.figure, block.top, block.x0, isDone || (isActive && reveal >= 30))}
              </g>
            );
          }

          if (block.line.kind === "plot" && block.line.plot) {
            const plot = block.line.plot;
            const m = plotMap(plot, block.top);
            const d = plot.points
              .filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))
              .map((p, i) => `${i === 0 ? "M" : "L"}${m.sx(p[0]).toFixed(1)},${m.sy(p[1]).toFixed(1)}`)
              .join(" ");
            const axisProgress = isDone ? 1 : Math.min(1, reveal / 20);
            const curveProgress = isDone ? 1 : Math.min(1, Math.max(0, (reveal - 20) / 40));
            const y0 = plot.yMin <= 0 && plot.yMax >= 0 ? m.sy(0) : m.Y0 + m.H;
            const x0 = plot.xMin <= 0 && plot.xMax >= 0 ? m.sx(0) : m.X0;
            return (
              <g key={`plot-${block.index}`}>
                <line x1={m.X0} y1={y0} x2={m.X0 + m.W * axisProgress} y2={y0} stroke={INK} strokeWidth={3} strokeLinecap="round" />
                <line x1={x0} y1={m.Y0} x2={x0} y2={m.Y0 + m.H * axisProgress} stroke={INK} strokeWidth={3} strokeLinecap="round" />
                <text x={m.X0 + m.W - 8} y={y0 - 12} fontFamily={FONT} fontSize={30} fill={INK}>x</text>
                <text x={x0 + 10} y={m.Y0 + 26} fontFamily={FONT} fontSize={30} fill={INK}>y</text>
                <text x={m.X0} y={y0 + 34} fontFamily={FONT} fontSize={24} fill={INK}>{plot.xMin}</text>
                <text x={m.X0 + m.W - 30} y={y0 + 34} fontFamily={FONT} fontSize={24} fill={INK}>{plot.xMax}</text>
                <text x={x0 - 92} y={m.Y0 + m.H + 4} fontFamily={FONT} fontSize={24} fill={INK}>{plot.yMin}</text>
                <text x={x0 - 92} y={m.Y0 + 22} fontFamily={FONT} fontSize={24} fill={INK}>{plot.yMax}</text>
                {plot.label ? (
                  <text x={m.X0 + m.W * 0.62} y={m.Y0 + 26} fontFamily={FONT} fontSize={36} fill={OP_INK}>{plot.label}</text>
                ) : null}
                {d ? (
                  <path
                    d={d}
                    pathLength={1}
                    fill="none"
                    stroke={OP_INK}
                    strokeWidth={5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeDasharray={1}
                    strokeDashoffset={1 - curveProgress}
                  />
                ) : null}
              </g>
            );
          }

          const visibleGlyphs = glyphs.slice(0, visibleCount);
          const last = visibleGlyphs[visibleGlyphs.length - 1];
          if (isActive && last && visibleCount < total + 0) {
            pencil = { x: last.x + measure(last.text, last.size), y: last.y };
          }
          const strokeFraction = (s: Stroke) => {
            if (isDone) return 1;
            if (total === 0) return 1;
            const frac = visibleCount / total;
            const minX = Math.min(...block.main.glyphs.map((g) => block.x0 + g.x), block.x0);
            const maxX = Math.max(...block.main.glyphs.map((g) => block.x0 + g.x + measure(g.text, g.size)), block.x0 + 1);
            const at = (s.x1 - minX) / Math.max(1, maxX - minX);
            return frac >= at ? 1 : 0;
          };

          const checkMark = block.line.check === "verified" ? "✓" : block.line.check === "mismatch" ? "✗" : block.line.check === "unverified" ? "?" : null;
          const checkColor = block.line.check === "verified" ? GREEN : block.line.check === "mismatch" ? RED : PENCIL;
          const isAnswer = block.line.kind === "answer";
          const answerBox = isAnswer && block.main.glyphs.length > 0
            ? (() => {
                const left = block.x0 - 18;
                const right = block.x0 + block.main.width + 18;
                const top = block.top + 4;
                const bottom = block.top + block.main.ascent + block.main.descent + 28;
                return `M${left},${top} L${right},${top} L${right},${bottom} L${left},${bottom} Z`;
              })()
            : null;

          return (
            <g key={`line-${block.index}`}>
              {visibleGlyphs.map((g, i) => (
                <text key={i} x={g.x} y={g.y} fontFamily={FONT} fontSize={g.size} fill={g.ink} fontWeight={g.ink === OP_INK ? 500 : 600}>
                  {g.text}
                </text>
              ))}
              {strokes.map((s, i) => (
                <line
                  key={i}
                  x1={s.x1}
                  y1={s.y1}
                  x2={s.x2}
                  y2={s.y2}
                  stroke={INK}
                  strokeWidth={3}
                  strokeLinecap="round"
                  opacity={strokeFraction(s)}
                />
              ))}
              {answerBox ? (
                <path
                  d={answerBox}
                  pathLength={1}
                  fill="none"
                  stroke={GREEN}
                  strokeWidth={4}
                  strokeLinejoin="round"
                  strokeDasharray={1}
                  strokeDashoffset={isDone || (isActive && reveal >= total) ? 0 : 1}
                  style={{ transition: "stroke-dashoffset 600ms ease-out" }}
                />
              ) : null}
              {checkMark && (isDone || (isActive && reveal >= total)) ? (
                <text x={BOARD_W - 150} y={block.top + block.main.ascent + 10} fontFamily={FONT} fontSize={54} fill={checkColor} fontWeight={700}>
                  {checkMark}
                </text>
              ) : null}
            </g>
          );
        })}

        {pencil && !complete ? (
          <g transform={`translate(${(pencil as { x: number; y: number }).x + 4} ${(pencil as { x: number; y: number }).y - 14}) rotate(-38)`} aria-hidden="true">
            <rect x={0} y={-9} width={86} height={18} rx={5} fill="#fbbf24" stroke="#92400e" strokeWidth={1.5} />
            <polygon points="86,-9 104,0 86,9" fill="#fde68a" stroke="#92400e" strokeWidth={1.5} />
            <polygon points="100,-3 104,0 100,3" fill={INK} />
          </g>
        ) : null}
      </svg>
    </div>
  );
}
