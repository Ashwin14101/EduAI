"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";

/**
 * BoardStepRenderer: High-performance, lag-free step-by-step AI whiteboard renderer.
 * Inspired by whiteboard-ai-tutor protocol with robust KaTeX math & CGPA formula rendering.
 */

export interface BoardOp {
  op: "write" | "line" | "arrow" | "rect" | "path" | "ellipse" | "erase" | "latex";
  id: string;
  x?: number;
  y?: number;
  x2?: number;
  y2?: number;
  text?: string;
  latex?: string;
  size?: number;
  color?: string;
  width?: number;
  points?: [number, number][];
  underline?: boolean;
  dash?: boolean;
}

export interface BoardStep {
  step_number: number;
  narration: string;
  ops: BoardOp[];
}

interface BoardStepRendererProps {
  steps: BoardStep[];
  currentStepIndex: number;
  onStepComplete?: () => void;
  onStepChange?: (index: number) => void;
  canvasWidth?: number;
  canvasHeight?: number;
  narrationDuration?: number; // ms, for auto-advance timing
  opAnimationDelay?: number; // ms between ops (default 75)
  enableHotspots?: boolean; // highlight confusing parts
}

function renderKaTeX(latexStr: string, isDisplay: boolean = false): string {
  try {
    // Detect multi-line formulas (align*, equation*, etc.)
    const isMultiline = latexStr.includes("\\\\") || latexStr.includes("&=");
    return katex.renderToString(latexStr, {
      displayMode: isDisplay || isMultiline,
      throwOnError: false,
      trust: false,
    });
  } catch (error) {
    console.warn("KaTeX render failed for:", latexStr, error);
    return `<div style="color: red; font-family: monospace;">${latexStr}</div>`;
  }
}

function renderBoardOp(op: BoardOp, erasedIds: Set<string>, key: string): React.ReactNode {
  if (erasedIds.has(op.id)) return null;

  const color = op.color || "#1e293b";
  const strokeWidth = op.width || 2;

  switch (op.op) {
    case "write":
      return (
        <text
          key={key}
          x={op.x ?? 0}
          y={op.y ?? 0}
          fontSize={op.size ?? 22}
          fill={color}
          fontFamily="'JetBrains Mono', 'Segoe UI', monospace"
          textAnchor="start"
          dominantBaseline="middle"
        >
          {op.text || ""}
        </text>
      );

    case "latex": {
      const isMultiline = op.latex?.includes("\\\\") || op.latex?.includes("&=");
      const html = renderKaTeX(op.latex || op.text || "", isMultiline);
      return (
        <foreignObject
          key={key}
          x={op.x ?? 0}
          y={op.y ?? 0}
          width={op.x2 ? (op.x2 - (op.x ?? 0)) : 400}
          height={op.y2 ? (op.y2 - (op.y ?? 0)) : 120}
          style={{ overflow: "visible" }}
        >
          <div
            style={{
              color: color,
              fontSize: `${op.size ?? 20}px`,
              padding: "8px",
              backgroundColor: "rgba(255, 255, 255, 0.9)",
              borderRadius: "4px",
              lineHeight: "1.6",
            }}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        </foreignObject>
      );
    }

    case "line":
      return (
        <line
          key={key}
          x1={op.x ?? 0}
          y1={op.y ?? 0}
          x2={op.x2 ?? op.x ?? 0}
          y2={op.y2 ?? op.y ?? 0}
          stroke={color}
          strokeWidth={strokeWidth}
          strokeDasharray={op.dash ? "6,6" : undefined}
          strokeLinecap="round"
        />
      );

    case "arrow":
      return (
        <g key={key}>
          <defs>
            <marker
              id={`arrow-${key}`}
              markerWidth="10"
              markerHeight="10"
              refX="8"
              refY="3"
              orient="auto"
            >
              <polygon points="0 0, 10 3, 0 6" fill={color} />
            </marker>
          </defs>
          <line
            x1={op.x ?? 0}
            y1={op.y ?? 0}
            x2={op.x2 ?? op.x ?? 0}
            y2={op.y2 ?? op.y ?? 0}
            stroke={color}
            strokeWidth={strokeWidth}
            markerEnd={`url(#arrow-${key})`}
            strokeLinecap="round"
          />
        </g>
      );

    case "rect":
      return (
        <rect
          key={key}
          x={op.x ?? 0}
          y={op.y ?? 0}
          width={Math.abs((op.x2 ?? 0) - (op.x ?? 0))}
          height={Math.abs((op.y2 ?? 0) - (op.y ?? 0))}
          stroke={color}
          strokeWidth={strokeWidth}
          fill="none"
          rx={6}
          strokeDasharray={op.dash ? "6,6" : undefined}
        />
      );

    case "ellipse":
      return (
        <ellipse
          key={key}
          cx={op.x ?? 0}
          cy={op.y ?? 0}
          rx={Math.abs((op.x2 ?? 0) - (op.x ?? 0)) / 2}
          ry={Math.abs((op.y2 ?? 0) - (op.y ?? 0)) / 2}
          stroke={color}
          strokeWidth={strokeWidth}
          fill="none"
        />
      );

    case "path":
      return (
        <path
          key={key}
          d={op.text || ""}
          stroke={color}
          strokeWidth={strokeWidth}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );

    default:
      return null;
  }
}

export default function BoardStepRenderer({
  steps,
  currentStepIndex,
  onStepComplete,
  onStepChange,
  canvasWidth = 1200,
  canvasHeight = 700,
  opAnimationDelay = 75,
  enableHotspots = true,
}: BoardStepRendererProps & { opAnimationDelay?: number; enableHotspots?: boolean }) {
  const [erasedIds, setErasedIds] = useState<Set<string>>(new Set());
  const [isPlaying, setIsPlaying] = useState(false);
  const [animatedOpCount, setAnimatedOpCount] = useState<number>(0);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const strokeTimerRef = useRef<NodeJS.Timeout | null>(null);

  const currentStep = steps[currentStepIndex] || steps[0] || {
    step_number: 1,
    narration: "Loading lesson steps...",
    ops: [],
  };

  // Staggered stroke animation when step changes
  useEffect(() => {
    setAnimatedOpCount(0);
    const totalOps = currentStep.ops?.length || 0;
    if (totalOps === 0) return;

    let count = 0;
    const interval = setInterval(() => {
      count++;
      setAnimatedOpCount(count);
      if (count >= totalOps) {
        clearInterval(interval);
        onStepComplete?.();
      }
    }, opAnimationDelay);

    return () => clearInterval(interval);
  }, [currentStepIndex, currentStep.ops, opAnimationDelay, onStepComplete]);

  // Aggregate all ops up to current step (with animation count for current step)
  const accumulatedOps = useMemo(() => {
    const ops: BoardOp[] = [];
    const erased = new Set<string>();

    for (let i = 0; i <= currentStepIndex && i < steps.length; i++) {
      const step = steps[i];
      if (!step || !step.ops) continue;

      // For past steps, show all ops. For current step, show up to animatedOpCount
      const limit = i === currentStepIndex ? animatedOpCount : step.ops.length;
      for (let j = 0; j < limit && j < step.ops.length; j++) {
        const op = step.ops[j];
        if (op.op === "erase") {
          erased.add(op.id);
        } else {
          ops.push(op);
        }
      }
    }
    setErasedIds(erased);
    return ops;
  }, [steps, currentStepIndex, animatedOpCount]);

  // Auto-advance play mode
  useEffect(() => {
    if (isPlaying) {
      timerRef.current = setTimeout(() => {
        if (currentStepIndex < steps.length - 1) {
          onStepChange?.(currentStepIndex + 1);
        } else {
          setIsPlaying(false);
        }
      }, 5000);
    }
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [isPlaying, currentStepIndex, steps.length, onStepChange]);

  // Hotspot detection: highlight LaTeX formulas with certain keywords
  const isConfusingFormula = (latex?: string) => {
    if (!latex) return false;
    const confusings = ["\\frac", "\\sqrt", "\\sum", "\\int", "\\partial"];
    return confusings.some((kw) => latex.includes(kw));
  };

  return (
    <div className="flex flex-col gap-4 w-full max-w-6xl mx-auto">
      {/* Interactive Toolbar & Step Control Header */}
      <div className="flex justify-between items-center bg-white border border-slate-200 p-3 rounded-xl shadow-sm">
        <div className="flex items-center gap-3">
          <span className="text-sm font-bold text-slate-800">
            Step {currentStepIndex + 1} of {Math.max(steps.length, 1)}
          </span>
          <div className="h-4 w-px bg-slate-200" />
          <button
            onClick={() => setIsPlaying(!isPlaying)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              isPlaying
                ? "bg-amber-100 text-amber-800 hover:bg-amber-200"
                : "bg-blue-600 text-white hover:bg-blue-700"
            }`}
          >
            {isPlaying ? "Pause Auto-Play" : "▶ Play Lesson"}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => onStepChange?.(Math.max(0, currentStepIndex - 1))}
            disabled={currentStepIndex === 0}
            className="px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-lg"
          >
            ← Previous
          </button>
          <button
            onClick={() => {
              if (currentStepIndex < steps.length - 1) {
                onStepChange?.(currentStepIndex + 1);
              } else {
                onStepComplete?.();
              }
            }}
            disabled={currentStepIndex >= steps.length - 1}
            className="px-4 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-40 rounded-lg shadow-sm"
          >
            Next Step →
          </button>
        </div>
      </div>

      {/* Whiteboard Canvas */}
      <div className="relative bg-[#fafaf8] border-2 border-slate-300 rounded-2xl shadow-xl overflow-hidden">
        <svg
          viewBox={`0 0 ${canvasWidth} ${canvasHeight}`}
          className="w-full h-auto max-h-[600px] select-none"
          style={{ background: "#fafaf8" }}
        >
          {/* Subtle grid pattern */}
          <defs>
            <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#e2e8f0" strokeWidth="0.75" opacity="0.6" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#grid)" />

          {/* Render all accumulated operations */}
          {accumulatedOps.map((op, idx) => renderBoardOp(op, erasedIds, `board-op-${idx}`))}
        </svg>

        {/* Live Step Badge */}
        <div className="absolute bottom-3 left-3 bg-slate-900/80 backdrop-blur text-white text-xs px-3 py-1.5 rounded-lg shadow">
          Chalkboard Active • Step {currentStepIndex + 1}
        </div>
      </div>

      {/* AI Explanation & Narration Box */}
      <div className="bg-gradient-to-r from-blue-50 to-indigo-50 border-l-4 border-blue-600 p-5 rounded-xl shadow-sm">
        <div className="flex items-center gap-2 mb-1.5">
          <span className="h-2 w-2 rounded-full bg-blue-600 animate-pulse" />
          <h4 className="text-xs font-bold uppercase tracking-wider text-blue-900">
            AI Teacher Explanation (Step {currentStepIndex + 1})
          </h4>
        </div>
        <p className="text-sm text-slate-800 leading-relaxed font-medium">
          {currentStep.narration || "Follow along as the AI writes and explains each concept step-by-step."}
        </p>
      </div>
    </div>
  );
}
