"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import katex from "katex";
import "katex/dist/katex.min.css";
import {
  ArrowRight,
  Brain,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  Layers,
  RefreshCw,
  RotateCw,
  Send,
} from "lucide-react";
import { STUDIO } from "@/components/onenote/studioTheme";
import { PartFlashcard } from "@/lib/explainApi";

export interface ActivePartCheckpoint {
  topic: string;
  partNumber: number;
  partTitle: string;
  partSummary: string;
  agentThought: string;
  checkQuestion: string;
  hint: string;
  quickOptions: string[];
  nextSubtopic: string;
  attemptNumber: number;
  status: "awaiting_answer" | "evaluating" | "remediating" | "mastered";
  lastDiagnosis?: string;
  masteryScore?: number;
  savedRecordsSummary?: string;
}

interface PartMasteryPanelProps {
  agentThinkingNote: string;
  generatingCheckpoint: boolean;
  checkpoint: ActivePartCheckpoint | null;
  flashcards: PartFlashcard[];
  masteredCardIds: string[];
  lectureActive: boolean;
  onToggleCardMastered: (id: string) => void;
  onSubmitAnswer: (answer: string) => void;
  onRequestRemediation: () => void;
  onContinueNextPart: () => void;
}

export function PartMasteryPanel({
  agentThinkingNote,
  generatingCheckpoint,
  checkpoint,
  flashcards,
  masteredCardIds,
  lectureActive,
  onToggleCardMastered,
  onSubmitAnswer,
  onRequestRemediation,
  onContinueNextPart,
}: PartMasteryPanelProps) {
  const [answerText, setAnswerText] = useState("");
  const [showHint, setShowHint] = useState(false);
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [activeMode, setActiveMode] = useState<"test" | "cards">("test");
  const panelRef = useRef<HTMLDivElement | null>(null);

  // Jump to newest Part's first flashcard whenever fresh cards arrive
  useEffect(() => {
    if (flashcards.length > 0) {
      const latestPart = flashcards[flashcards.length - 1].part_number;
      const firstOfLatest = flashcards.findIndex((c) => c.part_number === latestPart);
      setCardIndex(firstOfLatest >= 0 ? firstOfLatest : 0);
      setFlipped(false);
    }
  }, [flashcards.length]);

  // Automatically switch focus over to the Mastery Test whenever a Part finishes teaching (or to Flashcards once mastered!)
  useEffect(() => {
    setShowHint(false);
    setAnswerText("");
    if (checkpoint?.status === "awaiting_answer") {
      setActiveMode("test");
      panelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    } else if (checkpoint?.status === "mastered" && flashcards.length > 0) {
      setActiveMode("cards");
    }
  }, [checkpoint?.partNumber, checkpoint?.checkQuestion, checkpoint?.status, flashcards.length]);

  const hasAgentActivity = Boolean(agentThinkingNote || generatingCheckpoint || checkpoint);
  if (!hasAgentActivity && flashcards.length === 0) return null;

  const safeIdx = flashcards.length > 0 ? Math.min(cardIndex, flashcards.length - 1) : 0;
  const activeCard = flashcards[safeIdx] ?? null;
  const isCardMastered = activeCard ? masteredCardIds.includes(activeCard.id) : false;

  const renderedCardFormula =
    activeCard && activeCard.formula_latex
      ? katex.renderToString(activeCard.formula_latex, { throwOnError: false, displayMode: false })
      : "";

  const handleAnswerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = answerText.trim();
    if (!clean) return;
    setAnswerText("");
    onSubmitAnswer(clean);
  };

  return (
    <div ref={panelRef} className="no-print" style={{ display: "flex", flexDirection: "column", borderBottom: `1px solid ${STUDIO.chromeBorder}` }}>
      {/* Auto-Switch Mode Bar + Live Saved Data Sync Banner */}
      {checkpoint || flashcards.length > 0 ? (
        <div style={{ padding: "8px 10px", background: "#090b12", borderBottom: `1px solid ${STUDIO.chromeBorder}`, display: "flex", flexDirection: "column", gap: "6px" }}>
          <div style={{ display: "flex", gap: "5px" }}>
            <button
              type="button"
              onClick={() => setActiveMode("test")}
              style={{
                flex: 1,
                padding: "5px 8px",
                borderRadius: "6px",
                fontSize: "0.73rem",
                fontWeight: 700,
                cursor: "pointer",
                background: activeMode === "test" ? STUDIO.accentSoft : "transparent",
                border: `1px solid ${activeMode === "test" ? STUDIO.accentBright : STUDIO.chromeBorder}`,
                color: activeMode === "test" ? STUDIO.accentBright : STUDIO.textMuted,
              }}
            >
              1. Mastery Test {checkpoint?.status === "mastered" ? "✓" : ""}
            </button>
            <button
              type="button"
              onClick={() => setActiveMode("cards")}
              style={{
                flex: 1,
                padding: "5px 8px",
                borderRadius: "6px",
                fontSize: "0.73rem",
                fontWeight: 700,
                cursor: "pointer",
                background: activeMode === "cards" ? "rgba(0, 212, 184, 0.16)" : "transparent",
                border: `1px solid ${activeMode === "cards" ? STUDIO.teal : STUDIO.chromeBorder}`,
                color: activeMode === "cards" ? STUDIO.teal : STUDIO.textMuted,
              }}
            >
              2. Flashcards ({flashcards.length})
            </button>
          </div>

          {checkpoint?.savedRecordsSummary ? (
            <div style={{ fontSize: "0.69rem", color: "#99f6e4", display: "flex", flexDirection: "column", gap: "3px" }}>
              <span>✓ {checkpoint.savedRecordsSummary}</span>
              <div style={{ display: "flex", gap: "8px", color: STUDIO.textMuted }}>
                <Link href="/goals" style={{ color: STUDIO.accentBright, textDecoration: "none" }}>Weekly Goals →</Link>
                <Link href="/planner" style={{ color: STUDIO.teal, textDecoration: "none" }}>Study Plan →</Link>
                <Link href="/materials" style={{ color: STUDIO.textMuted, textDecoration: "none" }}>FSRS Deck →</Link>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Continuous Agent Thinking & Mastery Verification Loop */}
      {hasAgentActivity && (activeMode === "test" || !activeCard) ? (
        <div
          style={{
            padding: "10px",
            borderBottom: flashcards.length > 0 ? `1px solid ${STUDIO.chromeBorder}` : "none",
            background: "linear-gradient(180deg, rgba(245, 158, 11, 0.08), rgba(0, 212, 184, 0.04))",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", marginBottom: "6px" }}>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
                fontSize: "0.7rem",
                fontWeight: 700,
                letterSpacing: "0.05em",
                textTransform: "uppercase",
                color: checkpoint?.status === "mastered" ? STUDIO.teal : STUDIO.accentBright,
              }}
            >
              <Brain size={13} />
              {checkpoint ? `Part ${checkpoint.partNumber} Mastery Agent` : "Continuous Mastery Agent"}
            </span>
            {checkpoint?.attemptNumber && checkpoint.attemptNumber > 1 ? (
              <span style={{ fontSize: "0.68rem", color: STUDIO.textMuted }}>Check #{checkpoint.attemptNumber}</span>
            ) : null}
          </div>

          {agentThinkingNote ? (
            <div
              style={{
                fontSize: "0.74rem",
                lineHeight: 1.38,
                color: STUDIO.textMuted,
                padding: "5px 7px",
                borderRadius: "6px",
                background: "rgba(9, 11, 18, 0.72)",
                border: `1px solid ${STUDIO.chromeBorder}`,
                marginBottom: checkpoint ? "8px" : 0,
              }}
            >
              {agentThinkingNote}
            </div>
          ) : null}

          {checkpoint?.lastDiagnosis ? (
            <div
              style={{
                fontSize: "0.76rem",
                lineHeight: 1.4,
                padding: "6px 8px",
                borderRadius: "7px",
                marginBottom: "8px",
                color: checkpoint.status === "mastered" ? "#99f6e4" : "#fde68a",
                background: checkpoint.status === "mastered" ? "rgba(0, 212, 184, 0.12)" : "rgba(245, 158, 11, 0.14)",
                border: `1px solid ${checkpoint.status === "mastered" ? "rgba(0, 212, 184, 0.35)" : "rgba(245, 158, 11, 0.35)"}`,
              }}
            >
              {checkpoint.status === "mastered" && checkpoint.masteryScore !== undefined
                ? `✓ Mastered (${checkpoint.masteryScore}%): `
                : "Agent Diagnosis: "}
              {checkpoint.lastDiagnosis}
            </div>
          ) : null}

          {checkpoint && checkpoint.status === "awaiting_answer" ? (
            <div style={{ display: "flex", flexDirection: "column", gap: "7px" }}>
              <div style={{ fontSize: "0.81rem", fontWeight: 600, lineHeight: 1.42, color: STUDIO.text }}>
                {checkpoint.checkQuestion}
              </div>

              {checkpoint.quickOptions.length > 0 ? (
                <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                  {checkpoint.quickOptions.map((opt, idx) => (
                    <button
                      key={`${checkpoint.partNumber}-opt-${idx}`}
                      type="button"
                      onClick={() => onSubmitAnswer(opt)}
                      style={{
                        textAlign: "left",
                        padding: "7px 9px",
                        borderRadius: "7px",
                        background: "#101522",
                        border: `1px solid ${STUDIO.chromeBorder}`,
                        color: STUDIO.text,
                        fontSize: "0.76rem",
                        lineHeight: 1.35,
                        cursor: "pointer",
                      }}
                    >
                      <span style={{ color: STUDIO.accentBright, fontWeight: 700, marginRight: "6px" }}>
                        {String.fromCharCode(65 + idx)}.
                      </span>
                      {opt}
                    </button>
                  ))}
                </div>
              ) : null}

              <form onSubmit={handleAnswerSubmit} style={{ display: "flex", gap: "5px" }}>
                <input
                  type="text"
                  value={answerText}
                  onChange={(e) => setAnswerText(e.target.value)}
                  placeholder="Or explain in your own words…"
                  aria-label="Answer Part mastery check"
                  style={{
                    flex: 1,
                    minWidth: 0,
                    background: "#090b12",
                    border: `1px solid ${STUDIO.chromeBorder}`,
                    borderRadius: "7px",
                    padding: "6px 8px",
                    color: STUDIO.text,
                    fontSize: "0.77rem",
                    outline: "none",
                  }}
                />
                <button
                  type="submit"
                  disabled={!answerText.trim()}
                  title="Verify understanding"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "4px",
                    padding: "6px 9px",
                    borderRadius: "7px",
                    background: STUDIO.accent,
                    border: "none",
                    color: STUDIO.accentInk,
                    fontSize: "0.75rem",
                    fontWeight: 700,
                    cursor: answerText.trim() ? "pointer" : "not-allowed",
                    opacity: answerText.trim() ? 1 : 0.5,
                  }}
                >
                  <Send size={12} /> Check
                </button>
              </form>

              {showHint && checkpoint.hint ? (
                <div style={{ fontSize: "0.74rem", color: "#cbd5e1", background: "rgba(255,255,255,0.05)", padding: "6px 8px", borderRadius: "6px" }}>
                  Hint: {checkpoint.hint}
                </div>
              ) : null}

              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "6px", marginTop: "2px" }}>
                <div style={{ display: "flex", gap: "6px" }}>
                  {checkpoint.hint ? (
                    <button
                      type="button"
                      onClick={() => setShowHint((v) => !v)}
                      style={{ background: "none", border: "none", color: STUDIO.textMuted, fontSize: "0.72rem", cursor: "pointer", padding: 0, display: "inline-flex", alignItems: "center", gap: "3px" }}
                    >
                      <HelpCircle size={12} /> {showHint ? "Hide hint" : "Hint"}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={onRequestRemediation}
                    style={{ background: "none", border: "none", color: STUDIO.accentBright, fontSize: "0.72rem", fontWeight: 600, cursor: "pointer", padding: 0, display: "inline-flex", alignItems: "center", gap: "3px" }}
                  >
                    <RefreshCw size={11} /> Re-explain simpler
                  </button>
                </div>

                {checkpoint.nextSubtopic ? (
                  <button
                    type="button"
                    onClick={onContinueNextPart}
                    style={{ background: "none", border: "none", color: STUDIO.teal, fontSize: "0.72rem", fontWeight: 600, cursor: "pointer", padding: 0, display: "inline-flex", alignItems: "center", gap: "3px" }}
                  >
                    Skip → Part {checkpoint.partNumber + 1}
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}

          {checkpoint && (checkpoint.status === "evaluating" || checkpoint.status === "remediating") ? (
            <div style={{ fontSize: "0.77rem", color: STUDIO.teal, fontWeight: 600 }}>
              {checkpoint.status === "evaluating"
                ? "Evaluating whether Part " + checkpoint.partNumber + " clicked…"
                : "Writing targeted visual remediation on the board…"}
            </div>
          ) : null}

          {checkpoint && checkpoint.status === "mastered" && !lectureActive && checkpoint.nextSubtopic ? (
            <button
              type="button"
              onClick={onContinueNextPart}
              style={{
                width: "100%",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "6px",
                padding: "8px 10px",
                borderRadius: "8px",
                background: STUDIO.accent,
                border: `1px solid ${STUDIO.accentBright}`,
                color: STUDIO.accentInk,
                fontSize: "0.78rem",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Start Part {checkpoint.partNumber + 1}: {checkpoint.nextSubtopic.slice(0, 34)}
              {checkpoint.nextSubtopic.length > 34 ? "…" : ""} <ArrowRight size={13} />
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Auto-Generated Active-Recall Flashcards Deck for Completed Parts */}
      {activeCard && (activeMode === "cards" || !checkpoint) ? (
        <div style={{ padding: "10px", background: STUDIO.chrome }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "6px" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", fontSize: "0.7rem", fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", color: STUDIO.teal }}>
              <Layers size={12} /> Flashcards ({masteredCardIds.length}/{flashcards.length} mastered)
            </span>
            <span style={{ fontSize: "0.7rem", color: STUDIO.textMuted }}>
              {safeIdx + 1} / {flashcards.length}
            </span>
          </div>

          <div
            role="button"
            tabIndex={0}
            onClick={() => setFlipped((f) => !f)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setFlipped((f) => !f);
              }
            }}
            title="Click to flip flashcard"
            style={{
              padding: "10px",
              minHeight: "108px",
              borderRadius: "9px",
              background: flipped ? "rgba(0, 212, 184, 0.09)" : STUDIO.chromeRaised,
              border: `1px solid ${flipped ? "rgba(0, 212, 184, 0.38)" : STUDIO.chromeBorder}`,
              cursor: "pointer",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              gap: "8px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: "0.68rem" }}>
              <span style={{ color: STUDIO.accentBright, fontWeight: 700 }}>
                Part {activeCard.part_number} · {activeCard.tag}
              </span>
              <span style={{ color: STUDIO.textMuted, display: "inline-flex", alignItems: "center", gap: "3px" }}>
                <RotateCw size={10} /> {flipped ? "Answer" : "Tap to flip"}
              </span>
            </div>

            <div style={{ fontSize: "0.8rem", lineHeight: 1.42, color: STUDIO.text, fontWeight: flipped ? 500 : 600 }}>
              {flipped ? activeCard.back : activeCard.front}
            </div>

            {flipped && renderedCardFormula ? (
              <div
                style={{ fontSize: "0.82rem", color: "#99f6e4", overflowX: "auto", paddingTop: "2px" }}
                dangerouslySetInnerHTML={{ __html: renderedCardFormula }}
              />
            ) : null}
          </div>

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: "7px", gap: "6px" }}>
            <div style={{ display: "inline-flex", gap: "4px" }}>
              <button
                type="button"
                disabled={flashcards.length <= 1}
                onClick={() => {
                  setFlipped(false);
                  setCardIndex((i) => (i - 1 + flashcards.length) % flashcards.length);
                }}
                aria-label="Previous flashcard"
                className="learn-pill-btn"
                style={{ padding: "4px 7px" }}
              >
                <ChevronLeft size={13} />
              </button>
              <button
                type="button"
                disabled={flashcards.length <= 1}
                onClick={() => {
                  setFlipped(false);
                  setCardIndex((i) => (i + 1) % flashcards.length);
                }}
                aria-label="Next flashcard"
                className="learn-pill-btn"
                style={{ padding: "4px 7px" }}
              >
                <ChevronRight size={13} />
              </button>
            </div>

            <button
              type="button"
              onClick={() => onToggleCardMastered(activeCard.id)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                padding: "4px 9px",
                borderRadius: "6px",
                fontSize: "0.72rem",
                fontWeight: 700,
                cursor: "pointer",
                background: isCardMastered ? "rgba(0, 212, 184, 0.18)" : "rgba(255,255,255,0.05)",
                border: `1px solid ${isCardMastered ? "rgba(0, 212, 184, 0.45)" : STUDIO.chromeBorder}`,
                color: isCardMastered ? STUDIO.teal : STUDIO.textMuted,
              }}
            >
              <CheckCircle2 size={12} />
              {isCardMastered ? "Mastered" : "Mark got it"}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
