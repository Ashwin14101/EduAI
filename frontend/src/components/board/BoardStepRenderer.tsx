/**
 * BoardStepRenderer: shows a lesson as a whiteboard, one step at a time.
 *
 * Two ways to feed it:
 * - `beat` alone: each new beat is placed on the board as it arrives (used by the live lesson board).
 * - `history` (the steps so far, in order): the board is drawn from the history, so the page list
 *   can jump to any step. Only a step that has just been added is written with the pencil.
 *
 * Controls, kept simple:
 * - Pause / Resume stops and restarts the pencil.
 * - Next (or Space): while a step is still being written, the first press finishes it; the next press
 *   moves on. A line is never cut off mid-word.
 * - Auto-play (`autoAdvance`): moves on by itself a moment after each step is finished.
 *
 * Styling is inline because this project does not load Tailwind.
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
  /** Move on by itself a moment after each step is finished. */
  autoAdvance?: boolean;
  /** Same as autoAdvance: the live lecture uses this name. */
  autoPlay?: boolean;
  /** Writing speed multiplier: 1 is normal, 2 is twice as fast (clamped to 0.6 to 2.5). */
  speed?: number;
  /** Text shown while the lesson is being prepared. */
  loadingLabel?: string;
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
// A short pause after a step is written, before auto-play moves on.
const AUTO_PAUSE_MS = 1200;

function toPlacement(beat: Beat): { beat_number: number; title: string | undefined; ops: NonNullable<Beat["ops"]> } {
  return { beat_number: beat.beat_number, title: beat.title, ops: beat.ops ?? [] };
}

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
}

interface Chrome {
  panel: React.CSSProperties;
  header: React.CSSProperties;
  title: string;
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
  header: { position: "relative", zIndex: 2, display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", padding: "14px 20px", background: "#12141c", borderBottom: "1px solid #1e293b" },
  title: "#f8fafc",
  caption: { position: "relative", zIndex: 2, background: "#161924", border: "1px solid #334155", borderRadius: "12px", padding: "12px 16px" },
  captionText: "#e2e8f0",
  footer: { position: "relative", zIndex: 2, display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "8px", padding: "8px 20px", borderTop: "1px solid #1e293b", fontSize: "12px", color: "#94a3b8" },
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
  header: { position: "relative", zIndex: 2, display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", padding: "10px 14px", borderBottom: "1px solid #edebe9", background: "#ffffff" },
  title: "#201f1e",
  caption: { position: "relative", zIndex: 2, background: "#faf9f8", border: "1px solid #edebe9", borderRadius: "8px", padding: "10px 14px" },
  captionText: "#201f1e",
  footer: { position: "relative", zIndex: 2, display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "8px", padding: "6px 14px", borderTop: "1px solid #edebe9", fontSize: "12px", color: "#605e5c", background: "#ffffff" },
  pauseButton: { ...button, background: "#f3f2f1", color: "#201f1e", border: "1px solid #c8c6c4" },
  nextButton: { ...button, background: "#f59e0b", color: "#1a1305", border: "1px solid #fbbf24" },
};

export function BoardStepRenderer({
  beat,
  history,
  embedded = false,
  autoAdvance = false,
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

  const currentPage = board.pages.length ? board.pages[board.pages.length - 1] : null;
  const totalUnits = beatUnits(currentPage, board.currentBeatStart, board.currentBeatCount);
  const writing = totalUnits > 0 && revealed < totalUnits;
  const finished = totalUnits > 0 && revealed >= totalUnits;

  // A new step starts with the first unit. Earlier steps (after jumping back) are shown in full.
  useEffect(() => {
    const isNewStep = history ? history.length > shownStepsRef.current : true;
    shownStepsRef.current = history ? history.length : 0;
    if (totalUnits <= 0) setRevealed(0);
    else setRevealed(isNewStep ? 1 : totalUnits);
  }, [board, totalUnits, history]);

  // The pencil: one unit per tick. Pausing simply stops scheduling ticks.
  const unitMs = Math.max(8, Math.round(WRITE_UNIT_MS / Math.min(2.5, Math.max(0.6, speed))));
  useEffect(() => {
    if (isPaused || totalUnits <= 0 || revealed >= totalUnits) return;
    const id = window.setTimeout(() => setRevealed((r) => Math.min(r + 1, totalUnits)), unitMs);
    return () => window.clearTimeout(id);
  }, [isPaused, revealed, totalUnits, unitMs]);

  // Next: finish the line being written first, then move on. Kept in a ref so the Space key always sees the latest.
  const nextRef = useRef<() => void>(() => {});
  nextRef.current = () => {
    if (writing) setRevealed(totalUnits);
    else onAdvance();
  };

  // Auto-play: move on a moment after each step is finished.
  const advanceRef = useRef(onAdvance);
  advanceRef.current = onAdvance;
  const auto = autoAdvance || autoPlay;
  useEffect(() => {
    if (!auto || isPaused || !finished || !beat) return;
    const id = window.setTimeout(() => advanceRef.current(), AUTO_PAUSE_MS);
    return () => window.clearTimeout(id);
  }, [auto, isPaused, finished, beat]);

  // Space advances, as the footer says. Only for the history-driven board, so the live teacher board keeps its own keys.
  useEffect(() => {
    if (!history) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || isTyping(e.target) || !beat) return;
      e.preventDefault();
      nextRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [history, beat]);

  if (isLoading) {
    return (
      <div style={{ ...chrome.panel, alignItems: "center", justifyContent: "center", padding: "32px" }}>
        <p style={{ color: embedded ? "#92400e" : "#00d4b8", fontWeight: 600, fontSize: "16px" }}>{loadingLabel || "Preparing live whiteboard chapter…"}</p>
      </div>
    );
  }

  if (!beat && board.pages.length === 0) {
    return (
      <div style={{ ...chrome.panel, alignItems: "center", justifyContent: "center", padding: "32px", color: "#94a3b8" }}>
        <p style={{ fontSize: "20px", fontWeight: 600, marginBottom: "8px", color: chrome.title }}>Whiteboard ready</p>
        <p style={{ fontSize: "14px" }}>Ask any topic or click “1-Hr Lecture” to watch the AI teach step by step.</p>
      </div>
    );
  }

  const percentWritten = totalUnits > 0 ? Math.round((Math.min(revealed, totalUnits) / totalUnits) * 100) : 100;
  const accent = embedded ? "#92400e" : "#00d4b8";

  let hint = "";
  if (!beat) hint = "Lesson complete.";
  else if (isPaused) hint = "Paused. Press Resume to continue.";
  else if (auto) hint = "Auto-writing and advancing continuously.";
  else if (writing) hint = "Press Space or Finish step to finish this line.";
  else if (userWaitingForClick) hint = "Press Space or Next step to continue.";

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
          <button type="button" onClick={() => onPauseToggle(!isPaused)} style={chrome.pauseButton} aria-pressed={isPaused}>
            {isPaused ? "▶ Resume" : "❚❚ Pause"}
          </button>
          <button type="button" onClick={() => nextRef.current()} style={chrome.nextButton} disabled={!beat && !writing}>
            {writing ? "Finish line ⏭" : "Next step →"}
          </button>
        </div>
      </div>

      {/* Board */}
      <div style={{ flex: embedded ? "none" : 1, padding: embedded ? "14px 14px 8px" : "16px 20px 8px", display: "flex", flexDirection: "column", minHeight: 0 }}>
        <WhiteboardCanvas page={currentPage} currentBeatStart={board.currentBeatStart} currentBeatCount={board.currentBeatCount} revealed={revealed} />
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

      {/* Footer: how much of this step is written, and what to do next */}
      <div style={chrome.footer}>
        <span>
          Board page {board.pages.length} · this step {percentWritten}% written
        </span>
        {hint && <span style={{ color: accent, fontWeight: 600 }}>{hint}</span>}
      </div>
    </div>
  );
}
