/**
 * BoardStepRenderer: Progressive rendering of Acts → Beats on interactive whiteboard.
 *
 * Features:
 * - Render each beat's board operations (write, latex, arrows) with KaTeX math support
 * - Display AI narration and "Click to Continue" affordance
 * - Track progress (Act N of M, Beat X of Y)
 * - Support pause/resume
 */

"use client";

import React, { useEffect, useState } from "react";
import { ChevronRight, Pause, Play } from "lucide-react";
import katex from "katex";
import "katex/dist/katex.min.css";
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

export function BoardStepRenderer({
  beat,
  isLoading,
  isPaused,
  userWaitingForClick,
  currentProgress,
  onAdvance,
  onPauseToggle,
}: BoardStepRendererProps) {
  const [visibleOpsCount, setVisibleOpsCount] = useState<number>(0);

  // Reset visible ops when beat changes
  useEffect(() => {
    setVisibleOpsCount(1);
    const timer = setInterval(() => {
      setVisibleOpsCount((prev) => {
        if (beat && beat.ops && prev < beat.ops.length) {
          return prev + 1;
        }
        clearInterval(timer);
        return prev;
      });
    }, 800);
    return () => clearInterval(timer);
  }, [beat]);

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-full min-h-[500px] bg-[#0b0c10] text-white p-8 rounded-2xl">
        <div className="animate-spin h-10 w-10 border-4 border-[#00d4b8] border-t-transparent rounded-full mb-4" />
        <p className="text-[#00d4b8] font-medium text-lg">Compiling PDF into Whiteboard Steps...</p>
      </div>
    );
  }

  if (!beat) {
    return (
      <div className="flex flex-col items-center justify-center h-full min-h-[500px] bg-[#0b0c10] text-slate-300 p-8 rounded-2xl">
        <p className="text-xl font-semibold mb-2">Whiteboard Ready</p>
        <p className="text-sm text-slate-400">Start a lesson or upload PDF materials to generate step-by-step whiteboard notes.</p>
      </div>
    );
  }

  const currentOps = beat.ops ? beat.ops.slice(0, visibleOpsCount) : [];

  return (
    <div className="flex flex-col h-full bg-[#0b0c10] text-white rounded-2xl border border-slate-800 shadow-2xl overflow-hidden">
      {/* Top Progress Bar & Controls */}
      <div className="flex items-center justify-between px-6 py-4 bg-[#12141c] border-b border-slate-800">
        <div className="flex items-center gap-3">
          <div className="w-3 h-3 rounded-full bg-[#00d4b8] animate-pulse" />
          <div>
            <span className="text-xs font-semibold text-[#00d4b8] tracking-wider uppercase">{currentProgress}</span>
            <h2 className="text-base font-bold text-white">{beat.title || "Interactive Concept Step"}</h2>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => onPauseToggle(!isPaused)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1f2230] hover:bg-[#2a2e42] text-xs font-medium text-slate-300 transition"
          >
            {isPaused ? <Play size={14} className="text-[#00d4b8]" /> : <Pause size={14} className="text-amber-400" />}
            {isPaused ? "Resume" : "Pause"}
          </button>
          <button
            onClick={onAdvance}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#00d4b8] hover:bg-[#00bda4] text-xs font-bold text-[#0b0c10] transition shadow-lg shadow-[#00d4b8]/20"
          >
            Next Step <ChevronRight size={14} />
          </button>
        </div>
      </div>

      {/* Main Whiteboard Canvas Area */}
      <div className="relative flex-1 p-8 bg-[#0f111a] flex flex-col justify-between overflow-y-auto">
        {/* Narration Box */}
        {beat.narration && (
          <div className="bg-[#161924]/90 border border-slate-700/60 rounded-xl p-4 mb-6 backdrop-blur shadow-md">
            <p className="text-xs font-semibold text-[#00d4b8] uppercase tracking-wider mb-1">AI Teacher Narration</p>
            <p className="text-sm text-slate-200 leading-relaxed font-sans">{beat.narration}</p>
          </div>
        )}

        {/* Dynamic Board Operations (Writing, LaTeX, Equations, Steps) */}
        <div className="space-y-4 my-auto min-h-[280px] flex flex-col justify-center">
          {currentOps.map((op, idx) => {
            if (op.op === "write" && op.text) {
              return (
                <div
                  key={op.id || idx}
                  className="p-4 rounded-xl bg-[#161924] border border-slate-800 animate-fadeIn text-slate-200 text-lg font-medium shadow"
                  style={{ color: op.color || "#e2e8f0" }}
                >
                  {op.text}
                </div>
              );
            }
            if (op.op === "latex" && op.latex) {
              let htmlContent = op.latex;
              try {
                htmlContent = katex.renderToString(op.latex, {
                  displayMode: true,
                  throwOnError: false,
                });
              } catch (e) {
                htmlContent = `<span class="text-red-400">[LaTeX Error: ${op.latex}]</span>`;
              }
              return (
                <div
                  key={op.id || idx}
                  className="p-6 rounded-2xl bg-[#141722] border border-[#00d4b8]/30 shadow-xl animate-fadeIn text-center overflow-x-auto"
                >
                  <div
                    className="text-2xl text-[#00d4b8] my-2"
                    dangerouslySetInnerHTML={{ __html: htmlContent }}
                  />
                </div>
              );
            }
            if (op.op === "arrow") {
              return (
                <div key={op.id || idx} className="flex items-center justify-center py-2 text-[#00d4b8]">
                  <div className="h-0.5 w-16 bg-[#00d4b8] relative">
                    <div className="absolute right-0 top-1/2 -translate-y-1/2 w-2 h-2 border-t-2 border-r-2 border-[#00d4b8] rotate-45" />
                  </div>
                </div>
              );
            }
            return null;
          })}
        </div>

        {/* Footer Status */}
        <div className="flex items-center justify-between text-xs text-slate-400 mt-6 pt-4 border-t border-slate-800/80">
          <span>Showing {currentOps.length} of {beat.ops?.length || 0} board elements</span>
          {userWaitingForClick && (
            <span className="text-[#00d4b8] font-semibold animate-pulse">
              Click &quot;Next Step&quot; or press space to continue
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
