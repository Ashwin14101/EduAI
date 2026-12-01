/**
 * BoardStepRenderer: shows a PDF-compiled lesson as a whiteboard.
 *
 * Each beat is placed on a white 1600x900 board by the layout module (no overlaps).
 * Earlier steps stay on the board, the current step's elements appear in order, and the
 * AI narration is shown as a caption beneath. The student advances with "Next step" (or
 * the space bar, handled by the parent). Styling is inline because this project does not
 * load Tailwind.
 */

"use client";

import React, { useEffect, useRef, useState } from "react";
import { Beat } from "@/hooks/useBoardStepController";
import { BoardState, emptyBoard, placeBeat } from "@/lib/whiteboardLayout";
import { WhiteboardCanvas, beatUnits } from "@/components/board/WhiteboardCanvas";

export interface BoardStepRendererProps {
  beat: Beat | null;
  isLoading: boolean;
  isPaused: boolean;
  userWaitingForClick: boolean;
  currentProgress: string;
  onAdvance: () => void;
  onPauseToggle: (paused: boolean) => void;
}

// One writing unit is one character of text (a formula or arrow is a few units).
// 45 ms per unit writes about 22 characters a second, close to a person writing by hand.
const WRITE_UNIT_MS = 45;

const panel: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  height: "100%",
  minHeight: "480px",
  // Leave room for the board's floating status pills (Live / Epoch) at the top.
  marginTop: "56px",
  background: "#0b0c10",
  color: "#f8fafc",
  borderRadius: "16px",
  border: "1px solid #1e293b",
  overflow: "hidden",
  fontFamily: "var(--font-sans, system-ui, sans-serif)",
};

const button: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: "6px",
  padding: "7px 14px",
  borderRadius: "8px",
  border: "none",
  cursor: "pointer",
  fontSize: "13px",
  fontWeight: 600,
};

export function BoardStepRenderer({
  beat,
  isLoading,
  isPaused,
  userWaitingForClick,
  currentProgress,
  onAdvance,
  onPauseToggle,
}: BoardStepRendererProps) {
  const [board, setBoard] = useState<BoardState>(emptyBoard);
  const [revealed, setRevealed] = useState<number>(0);
  const placedKeyRef = useRef<string | null>(null);

  // Place each beat exactly once. The key ignores object identity, so re-renders are safe.
  useEffect(() => {
    if (!beat) return;
    const key = `${currentProgress}|${beat.title ?? ""}|${beat.narration}`;
    if (placedKeyRef.current === key) return;
    placedKeyRef.current = key;
    setBoard((prev) =>
      placeBeat(prev, { beat_number: beat.beat_number, title: beat.title, ops: beat.ops ?? [] })
    );
  }, [beat, currentProgress]);

  // Write the current step one unit (character) at a time, like a pencil moving across the board.
  const currentPage = board.pages.length ? board.pages[board.pages.length - 1] : null;
  const totalUnits = beatUnits(currentPage, board.currentBeatStart, board.currentBeatCount);

  useEffect(() => {
    if (totalUnits <= 0) {
      setRevealed(0);
      return;
    }
    let shown = 1;
    setRevealed(1);
    const timer = window.setInterval(() => {
      shown += 1;
      setRevealed(Math.min(shown, totalUnits));
      if (shown >= totalUnits) window.clearInterval(timer);
    }, WRITE_UNIT_MS);
    return () => window.clearInterval(timer);
  }, [board, totalUnits]);

  if (isLoading) {
    return (
      <div style={{ ...panel, alignItems: "center", justifyContent: "center", padding: "32px" }}>
        <p style={{ color: "#00d4b8", fontWeight: 600, fontSize: "16px" }}>Compiling PDF into whiteboard steps…</p>
      </div>
    );
  }

  if (!beat && board.pages.length === 0) {
    return (
      <div style={{ ...panel, alignItems: "center", justifyContent: "center", padding: "32px", color: "#cbd5e1" }}>
        <p style={{ fontSize: "20px", fontWeight: 600, marginBottom: "8px" }}>Whiteboard ready</p>
        <p style={{ fontSize: "14px", color: "#94a3b8" }}>Upload a PDF to generate step-by-step whiteboard notes.</p>
      </div>
    );
  }

  const page = currentPage;
  const percentWritten = totalUnits > 0 ? Math.round((Math.min(revealed, totalUnits) / totalUnits) * 100) : 100;

  return (
    <div style={panel}>
      {/* Header: progress, title and controls */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
          padding: "14px 20px",
          background: "#12141c",
          borderBottom: "1px solid #1e293b",
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: "11px", fontWeight: 700, color: "#00d4b8", letterSpacing: "0.08em", textTransform: "uppercase" }}>
            {currentProgress}
          </div>
          <div style={{ fontSize: "16px", fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {beat ? beat.title || "Concept step" : "Lesson complete"}
          </div>
        </div>
        <div style={{ display: "flex", gap: "8px", flexShrink: 0 }}>
          <button type="button" onClick={() => onPauseToggle(!isPaused)} style={{ ...button, background: "#1f2230", color: "#e2e8f0" }}>
            {isPaused ? "▶ Resume" : "❚❚ Pause"}
          </button>
          <button type="button" onClick={onAdvance} style={{ ...button, background: "#00d4b8", color: "#0b0c10" }}>
            Next step →
          </button>
        </div>
      </div>

      {/* Board */}
      <div style={{ flex: 1, padding: "16px 20px 8px", display: "flex", flexDirection: "column", minHeight: 0 }}>
        <WhiteboardCanvas
          page={page}
          currentBeatStart={board.currentBeatStart}
          currentBeatCount={board.currentBeatCount}
          revealed={revealed}
        />
      </div>

      {/* Narration caption: what the teacher is saying for this step */}
      {beat?.narration && (
        <div style={{ padding: "10px 20px 14px" }}>
          <div style={{ background: "#161924", border: "1px solid #334155", borderRadius: "12px", padding: "12px 16px" }}>
            <div style={{ fontSize: "11px", fontWeight: 700, color: "#00d4b8", letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: "4px" }}>
              AI teacher
            </div>
            <p style={{ fontSize: "15px", lineHeight: 1.6, color: "#e2e8f0", margin: 0 }}>{beat.narration}</p>
          </div>
        </div>
      )}

      {/* Footer: element progress and the next-step hint */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "8px",
          padding: "8px 20px",
          borderTop: "1px solid #1e293b",
          fontSize: "12px",
          color: "#94a3b8",
        }}
      >
        <span>
          Page {board.pages.length} · this step {percentWritten}% written
        </span>
        {userWaitingForClick && <span style={{ color: "#00d4b8", fontWeight: 600 }}>Click “Next step” or press space to continue</span>}
      </div>
    </div>
  );
}
