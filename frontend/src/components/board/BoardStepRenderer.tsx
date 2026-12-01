/**
 * BoardStepRenderer: Progressive rendering of Acts → Beats on interactive whiteboard.
 *
 * Features:
 * - Render each beat's board operations (write, latex, arrows)
 * - Validate KaTeX before rendering math expressions
 * - Display AI narration and "Click to Continue" affordance
 * - Track progress (Act N of M, Beat X of Y)
 * - Support pause/resume
 */

"use client";

import React, { useEffect, useRef, useState } from "react";
import { ChevronRight, Pause, Play, AlertCircle } from "lucide-react";
import { Beat, BoardOp } from "@/hooks/useBoardStepController";

export interface BoardStepRendererProps {
  beat: Beat | null;
  isLoading: boolean;
  isPaused: boolean;
  userWaitingForClick: boolean;
  currentProgress: string;
  onAdvance: () => void;
  onPauseToggle: (paused: boolean) => void;
}

interface RenderedOp {
  op: BoardOp;
  valid: boolean;
  error?: string;
}

/**
 * Validate KaTeX expression before rendering.
 * Returns {valid, error} to decide if we render or show error.
 */
function validateKaTeX(latex: string): { valid: boolean; error?: string } {
  if (!latex) return { valid: false, error: "Empty LaTeX" };

  // Basic sanity checks (don't use eval or sympify)
  const dangerousPatterns = ["__import__", "exec", "eval", "open("];
  for (const pattern of dangerousPatterns) {
    if (latex.includes(pattern)) {
      return { valid: false, error: "Unsafe LaTeX detected" };
    }
  }

  // Check for balanced braces and parens
  let braceCount = 0;
  let parenCount = 0;
  for (const char of latex) {
    if (char === "{") braceCount++;
    if (char === "}") braceCount--;
    if (char === "(") parenCount++;
    if (char === ")") parenCount--;
    if (braceCount < 0 || parenCount < 0) {
      return { valid: false, error: "Unbalanced delimiters" };
    }
  }

  if (braceCount !== 0 || parenCount !== 0) {
    return { valid: false, error: "Unbalanced delimiters" };
  }

  return { valid: true };
}

export function BoardStepRenderer({
  beat,
  isLoading,
  isPaused,
  userWaitingForClick,
  currentProgress,
  onAdvance,
  onPauseToggle,
}: BoardStepRendererProps) {
  const [renderedOps, setRenderedOps] = useState<RenderedOp[]>([]);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Process and render beat operations
  useEffect(() => {
    if (!beat) {
      setRenderedOps([]);
      return;
    }

    const validated: RenderedOp[] = beat.ops.map((op) => {
      if (op.op === "latex" && op.latex) {
        const validation = validateKaTeX(op.latex);
        return {
          op,
          valid: validation.valid,
          error: validation.error,
        };
      }
      return { op, valid: true };
    });

    setRenderedOps(validated);

    // Draw on canvas
    if (canvasRef.current) {
      const ctx = canvasRef.current.getContext("2d");
      if (ctx) {
        ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvasRef.current.width, canvasRef.current.height);

        // Render each operation
        for (const { op, valid, error } of validated) {
          if (op.op === "write" && op.text) {
            ctx.fillStyle = op.color || "#1f2937";
            ctx.font = `${op.size || 16}px sans-serif`;
            ctx.fillText(op.text, op.x, op.y);
          } else if (op.op === "latex") {
            if (!valid) {
              ctx.fillStyle = "#dc2626";
              ctx.font = "12px monospace";
              ctx.fillText(`[Math Error: ${error}]`, op.x, op.y);
            } else {
              // Placeholder: in production, render via KaTeX library
              ctx.fillStyle = op.color || "#7c3aed";
              ctx.font = `${(op.size || 18) * 0.8}px serif`;
              ctx.fillText(`${op.latex}`, op.x, op.y);
            }
          } else if (op.op === "arrow") {
            ctx.strokeStyle = op.color || "#000";
            ctx.beginPath();
            ctx.moveTo(op.x, op.y);
            // Simple arrow (x2, y2 not in op; using offset for demo)
            ctx.lineTo(op.x + 50, op.y + 50);
            ctx.stroke();
          }
        }
      }
    }
  }, [beat]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-96 bg-slate-50 rounded-lg border border-slate-200">
        <div className="text-center">
          <div className="animate-spin h-8 w-8 border-4 border-blue-500 border-t-transparent rounded-full mx-auto mb-2" />
          <p className="text-slate-600">Loading acts...</p>
        </div>
      </div>
    );
  }

  if (!beat) {
    return (
      <div className="flex items-center justify-center h-96 bg-slate-50 rounded-lg border border-slate-200">
        <div className="text-center">
          <p className="text-slate-600">No beats available. Upload a PDF to begin.</p>
        </div>
      </div>
    );
  }

  const hasErrors = renderedOps.some((r) => !r.valid);

  return (
    <div className="flex flex-col gap-4">
      {/* Header: Progress & Controls */}
      <div className="flex items-center justify-between bg-gradient-to-r from-blue-50 to-indigo-50 p-4 rounded-lg border border-blue-200">
        <div>
          <p className="text-sm font-semibold text-blue-900">{currentProgress}</p>
          {beat.title && (
            <p className="text-xs text-blue-700 mt-1">{beat.title}</p>
          )}
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => onPauseToggle(!isPaused)}
            className="p-2 hover:bg-white rounded-md transition"
            title={isPaused ? "Resume" : "Pause"}
          >
            {isPaused ? (
              <Play className="w-4 h-4 text-blue-600" />
            ) : (
              <Pause className="w-4 h-4 text-blue-600" />
            )}
          </button>
        </div>
      </div>

      {/* Canvas: Whiteboard */}
      <div className="bg-white border-2 border-slate-300 rounded-lg overflow-hidden shadow-sm">
        <canvas
          ref={canvasRef}
          width={800}
          height={600}
          className="w-full border-b border-slate-200"
        />
      </div>

      {/* Narration & Error State */}
      <div className="bg-slate-50 p-4 rounded-lg border border-slate-200">
        {hasErrors && (
          <div className="flex gap-2 items-start mb-3 p-3 bg-red-50 border border-red-200 rounded">
            <AlertCircle className="w-4 h-4 text-red-600 mt-0.5 flex-shrink-0" />
            <div className="text-sm text-red-700">
              <p className="font-semibold">Math validation error</p>
              {renderedOps
                .filter((r) => !r.valid)
                .map((r, i) => (
                  <p key={i} className="text-xs">{r.error}</p>
                ))}
            </div>
          </div>
        )}

        {/* AI Narration */}
        <div>
          <p className="text-sm font-semibold text-slate-700 mb-2">AI Explanation:</p>
          <p className="text-base text-slate-900 leading-relaxed italic">
            "{beat.narration}"
          </p>
        </div>
      </div>

      {/* Action: Continue / Waiting for Click */}
      {userWaitingForClick && (
        <button
          onClick={onAdvance}
          className="w-full px-6 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-semibold rounded-lg hover:from-blue-700 hover:to-indigo-700 transition flex items-center justify-center gap-2 shadow-md"
        >
          Continue to Next Beat
          <ChevronRight className="w-4 h-4" />
        </button>
      )}

      {/* Math Validation Indicator */}
      {beat.math_validated && (
        <div className="text-xs text-green-600 flex items-center gap-1">
          <span className="w-2 h-2 bg-green-600 rounded-full" />
          Math expressions validated
        </div>
      )}
    </div>
  );
}
