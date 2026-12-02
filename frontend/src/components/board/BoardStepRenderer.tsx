/**
 * BoardStepRenderer: shows a lesson as a whiteboard, one step at a time.
 *
 * Two ways to feed it:
 * - `beat` alone: each new beat is placed on the board as it arrives (used by the live lesson board).
 * - `history` (the steps so far, in order): the board is drawn from the history, so the page list
 *   can jump to any step. Only a step that has just been added is written with the pencil; jumping
 *   back shows the board in full.
 *
 * Each beat is placed on a white 1600x900 board by the layout module (no overlaps). The current step
 * is written one character at a time, and the AI narration is shown as a caption beneath. Styling is
 * inline because this project does not load Tailwind.
 */

"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Beat } from "@/hooks/useBoardStepController";
import { BoardState, emptyBoard, placeBeat } from "@/lib/whiteboardLayout";
import { WhiteboardCanvas, beatUnits } from "@/components/board/WhiteboardCanvas";

export interface BoardStepRendererProps {
  beat: Beat | null;
  /** All steps so far, in order, ending with the current one. When given, the board is drawn from it. */
  history?: Beat[];
  /** Light styling for use inside the OneNote-style frame, instead of the dark lesson panel. */
  embedded?: boolean;
  autoPlay?: boolean;
  speed?: number;
  loadingLabel?: string;
  isLoading: boolean;
  isPaused: boolean;
  userWaitingForClick: boolean;
  currentProgress: string;
  onAdvance: () => void;
  onPauseToggle: (paused: boolean) => void;
}

// One writing unit is one character of text (a formula or arrow is a few units).
const WRITE_UNIT_MS = 22;

function toPlacement(beat: Beat): { beat_number: number; title: string | undefined; ops: NonNullable<Beat["ops"]> } {
  return { beat_number: beat.beat_number, title: beat.title, ops: beat.ops ?? [] };
}

interface Chrome {
  panel: React.CSSProperties;
  header: React.CSSProperties;
  title: string;
  muted: string;
  caption: React.CSSProperties;
  captionText: string;
  footer: React.CSSProperties;
  pauseButton: React.CSSProperties;
  nextButton: React.CSSProperties;
}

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

const darkChrome: Chrome = {
  panel: {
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
  },
  header: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", padding: "14px 20px", background: "#12141c", borderBottom: "1px solid #1e293b" },
  title: "#f8fafc",
  muted: "#94a3b8",
  caption: { background: "#161924", border: "1px solid #334155", borderRadius: "12px", padding: "12px 16px" },
  captionText: "#e2e8f0",
  footer: { display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "8px", padding: "8px 20px", borderTop: "1px solid #1e293b", fontSize: "12px", color: "#94a3b8" },
  pauseButton: { ...button, background: "#1f2230", color: "#e2e8f0" },
  nextButton: { ...button, background: "#00d4b8", color: "#0b0c10" },
};

const lightChrome: Chrome = {
  panel: {
    display: "flex",
    flexDirection: "column",
    minHeight: "0",
    background: "transparent",
    color: "#201f1e",
    fontFamily: "'Segoe UI', system-ui, sans-serif",
  },
  header: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", padding: "10px 14px", borderBottom: "1px solid #edebe9", background: "#ffffff" },
  title: "#201f1e",
  muted: "#605e5c",
  caption: { background: "#faf9f8", border: "1px solid #edebe9", borderRadius: "8px", padding: "10px 14px" },
  captionText: "#201f1e",
  footer: { display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "8px", padding: "6px 14px", borderTop: "1px solid #edebe9", fontSize: "12px", color: "#605e5c", background: "#ffffff" },
  pauseButton: { ...button, background: "#f3f2f1", color: "#201f1e", border: "1px solid #c8c6c4" },
  nextButton: { ...button, background: "#7719aa", color: "#ffffff" },
};

export function BoardStepRenderer({
  beat,
  history,
  embedded = false,
  autoPlay = false,
  speed = 1,
  loadingLabel,
  isLoading,
  isPaused,
  userWaitingForClick,
  currentProgress,
  onAdvance,
  onPauseToggle,
}: BoardStepRendererProps) {
  const chrome = embedded ? lightChrome : darkChrome;
  const [placedBoard, setPlacedBoard] = useState<BoardState>(emptyBoard);
  const [revealed, setRevealed] = useState<number>(0);
  const placedKeyRef = useRef<string | null>(null);
  const shownStepsRef = useRef<number>(0);

  // Board drawn from the history: every step placed in order. Recomputed only when the history changes.
  const historyBoard = useMemo<BoardState | null>(
    () => (history ? history.reduce((acc, step) => placeBeat(acc, toPlacement(step)), emptyBoard()) : null),
    [history]
  );
  const board = historyBoard ?? placedBoard;

  // Legacy path: place each beat exactly once as it arrives. The key ignores object identity.
  useEffect(() => {
    if (history || !beat) return;
    const key = `${currentProgress}|${beat.title ?? ""}|${beat.narration}`;
    if (placedKeyRef.current === key) return;
    placedKeyRef.current = key;
    setPlacedBoard((prev) => placeBeat(prev, toPlacement(beat)));
  }, [beat, currentProgress, history]);

  // Write the current step one unit (character) at a time, like a pencil moving across the board.
  const currentPage = board.pages.length ? board.pages[board.pages.length - 1] : null;
  const totalUnits = beatUnits(currentPage, board.currentBeatStart, board.currentBeatCount);

  useEffect(() => {
    // Only a step that was just added is written. In the legacy path every beat is new.
    const isNewStep = history ? history.length > shownStepsRef.current : true;
    shownStepsRef.current = history ? history.length : 0;
    if (totalUnits <= 0) {
      setRevealed(0);
      return;
    }
    if (!isNewStep) {
      setRevealed(totalUnits);
      return;
    }
    let shown = 1;
    setRevealed(1);
    const intervalMs = Math.max(8, Math.round(WRITE_UNIT_MS / Math.max(0.6, Math.min(2.5, speed))));
    const timer = window.setInterval(() => {
      shown += 1;
      setRevealed(Math.min(shown, totalUnits));
      if (shown >= totalUnits) window.clearInterval(timer);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [board, totalUnits, history, speed]);

  if (isLoading) {
    return (
      <div style={{ ...chrome.panel, alignItems: "center", justifyContent: "center", padding: "32px" }}>
        <p style={{ color: embedded ? "#7719aa" : "#00d4b8", fontWeight: 600, fontSize: "16px" }}>
          {loadingLabel || "Preparing live whiteboard chapter…"}
        </p>
      </div>
    );
  }

  if (!beat && board.pages.length === 0) {
    return (
      <div style={{ ...chrome.panel, alignItems: "center", justifyContent: "center", padding: "32px", color: chrome.muted }}>
        <p style={{ fontSize: "20px", fontWeight: 600, marginBottom: "8px", color: chrome.title }}>Whiteboard ready</p>
        <p style={{ fontSize: "14px" }}>Ask any topic or click “1-Hr Lecture” to watch the AI teach step by step.</p>
      </div>
    );
  }

  const page = currentPage;
  const percentWritten = totalUnits > 0 ? Math.round((Math.min(revealed, totalUnits) / totalUnits) * 100) : 100;
  const accent = embedded ? "#7719aa" : "#00d4b8";

  return (
    <div style={chrome.panel}>
      {/* Header: progress, title and controls */}
      <div style={chrome.header}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: "11px", fontWeight: 700, color: accent, letterSpacing: "0.08em", textTransform: "uppercase" }}>
            {currentProgress}
          </div>
          <div style={{ fontSize: "16px", fontWeight: 700, color: chrome.title, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {beat ? beat.title || "Concept step" : "Lesson complete"}
          </div>
        </div>
        <div style={{ display: "flex", gap: "8px", flexShrink: 0 }}>
          <button type="button" onClick={() => onPauseToggle(!isPaused)} style={chrome.pauseButton}>
            {isPaused ? "▶ Resume" : "❚❚ Pause"}
          </button>
          <button type="button" onClick={onAdvance} style={chrome.nextButton}>
            Next step →
          </button>
        </div>
      </div>

      {/* Board */}
      <div style={{ flex: embedded ? "none" : 1, padding: embedded ? "14px 14px 8px" : "16px 20px 8px", display: "flex", flexDirection: "column", minHeight: 0 }}>
        <WhiteboardCanvas page={page} currentBeatStart={board.currentBeatStart} currentBeatCount={board.currentBeatCount} revealed={revealed} />
      </div>

      {/* Narration caption: what the teacher is saying for this step */}
      {beat?.narration && (
        <div style={{ padding: embedded ? "6px 14px 12px" : "10px 20px 14px" }}>
          <div style={chrome.caption}>
            <div style={{ fontSize: "11px", fontWeight: 700, color: accent, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: "4px" }}>
              AI teacher
            </div>
            <p style={{ fontSize: "15px", lineHeight: 1.6, color: chrome.captionText, margin: 0 }}>{beat.narration}</p>
          </div>
        </div>
      )}

      {/* Footer: how much of this step is written and the next-step hint */}
      <div style={chrome.footer}>
        <span>
          Board page {board.pages.length} · this step {percentWritten}% written
        </span>
        {autoPlay && !isPaused ? (
          <span style={{ color: accent, fontWeight: 600 }}>Auto-writing &amp; advancing continuously</span>
        ) : userWaitingForClick ? (
          <span style={{ color: accent, fontWeight: 600 }}>Click “Next step” or press space to continue</span>
        ) : null}
      </div>
    </div>
  );
}
