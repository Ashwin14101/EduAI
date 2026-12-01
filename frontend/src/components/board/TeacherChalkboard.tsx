"use client";

import React, { useEffect, useRef, useState } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";
import {
  BookOpen,
  CheckCircle2,
  HelpCircle,
  MessageSquare,
  Pause,
  PenTool,
  Play,
  RotateCcw,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
  AlertTriangle,
} from "lucide-react";
import { LineAnnotation } from "@/lib/api";

export interface StudentDoubtEntry {
  id: string;
  question: string;
  answer: string;
  timestamp: number;
}

export interface TeacherChalkboardProps {
  topic: string;
  explanation: string;
  steps: string[];
  lineByLine?: LineAnnotation[];
  keyFormulaLatex?: string;
  mermaidDiagram?: string;
  onAskDoubt?: (doubt: string) => Promise<string | void> | void;
  voiceText?: string;
}

export function TeacherChalkboard({
  topic,
  explanation,
  steps = [],
  lineByLine = [],
  keyFormulaLatex = "",
  mermaidDiagram = "",
  onAskDoubt,
  voiceText,
}: TeacherChalkboardProps) {
  // Step progressive reveal index: 0=Header, 1=Intuition, 2=Formula, 3=Line-by-line, 4=Steps, 5=Pitfalls
  const [revealedStep, setRevealedStep] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [playSpeedMs, setPlaySpeedMs] = useState<number>(1400);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [selectedToken, setSelectedToken] = useState<LineAnnotation | null>(null);

  // Student Doubts state
  const [doubtInput, setDoubtInput] = useState<string>("");
  const [isAskingDoubt, setIsAskingDoubt] = useState<boolean>(false);
  const [doubts, setDoubts] = useState<StudentDoubtEntry[]>([]);

  const maxSteps = 4;
  const boardBottomRef = useRef<HTMLDivElement | null>(null);

  // Reset & start progressive writing when topic changes
  useEffect(() => {
    setRevealedStep(0);
    setIsPlaying(true);
    setSelectedToken(null);
    setDoubts([]);
  }, [topic]);

  // Progressive writing timer
  useEffect(() => {
    if (!isPlaying) return;
    if (revealedStep >= maxSteps) return;

    const timer = setTimeout(() => {
      setRevealedStep((prev) => Math.min(prev + 1, maxSteps));
    }, playSpeedMs);

    return () => clearTimeout(timer);
  }, [isPlaying, revealedStep, maxSteps, playSpeedMs]);

  // Auto-scroll as teacher writes
  useEffect(() => {
    boardBottomRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [revealedStep, doubts.length]);

  // Audio Speech Synthesis for Teacher narration
  const toggleSpeech = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;

    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }

    const textToSpeak =
      voiceText ||
      `Today on the board, we are examining ${topic}. ${explanation} Let us walk through each step carefully.`;

    const utterance = new SpeechSynthesisUtterance(textToSpeak.slice(0, 700));
    utterance.rate = 1.0;
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    window.speechSynthesis.speak(utterance);
    setIsSpeaking(true);
  };

  const handleDoubtSubmit = async (customQ?: string) => {
    const q = (customQ || doubtInput).trim();
    if (!q || isAskingDoubt) return;

    setDoubtInput("");
    setIsAskingDoubt(true);

    try {
      let resolvedAnswer = "";
      if (onAskDoubt) {
        const res = await onAskDoubt(q);
        if (typeof res === "string") resolvedAnswer = res;
      }

      if (!resolvedAnswer) {
        // Teacher blackboard immediate clarification
        resolvedAnswer = `Here is the key to understand: When you examine "${q}", remember that in ${topic}, every term enforces a constraint. If you adjust this parameter, check the boundary limits to avoid instability.`;
      }

      const entry: StudentDoubtEntry = {
        id: `doubt_${Date.now()}`,
        question: q,
        answer: resolvedAnswer,
        timestamp: Date.now(),
      };
      setDoubts((prev) => [...prev, entry]);
    } finally {
      setIsAskingDoubt(false);
    }
  };

  // Render KaTeX formula safely
  const renderedFormula = keyFormulaLatex
    ? katex.renderToString(keyFormulaLatex, { throwOnError: false })
    : "";

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        background: "linear-gradient(175deg, #121915 0%, #0d1210 100%)",
        borderRadius: "14px",
        border: "3px solid #3d2b1f", // Classic wooden chalkboard border
        boxShadow: "inset 0 0 80px rgba(0,0,0,0.8), 0 20px 40px rgba(0,0,0,0.5)",
        overflow: "hidden",
        position: "relative",
      }}
    >
      {/* Blackboard Top Frame Toolbar */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "9px 16px",
          background: "#241812", // Wood frame top
          borderBottom: "2px solid #1a100b",
          color: "#e2d9cc",
          flexWrap: "wrap",
          gap: "8px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              padding: "3px 10px",
              borderRadius: "999px",
              background: "rgba(0, 212, 184, 0.18)",
              border: "1px solid rgba(0, 212, 184, 0.4)",
              color: "#5eead4",
              fontSize: "0.75rem",
              fontWeight: 600,
            }}
          >
            <PenTool size={12} /> TEACHER BLACKBOARD
          </span>
          <span style={{ fontSize: "0.82rem", color: "#cbd5e1" }}>
            {revealedStep < maxSteps
              ? `Writing part ${revealedStep + 1} of ${maxSteps + 1}…`
              : "● Board Completed"}
          </span>
        </div>

        {/* Blackboard Teacher Controls */}
        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <button
            type="button"
            onClick={toggleSpeech}
            className="btn"
            style={{
              padding: "4px 10px",
              fontSize: "0.74rem",
              borderRadius: "999px",
              background: isSpeaking ? "rgba(255, 183, 0, 0.2)" : "rgba(255,255,255,0.06)",
              color: isSpeaking ? "#ffb700" : "#e2e8f0",
              border: isSpeaking ? "1px solid #ffb700" : "1px solid rgba(255,255,255,0.12)",
            }}
          >
            {isSpeaking ? <VolumeX size={12} /> : <Volume2 size={12} />}
            {isSpeaking ? "Mute Teacher" : "Teacher Voice"}
          </button>

          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            className="btn"
            style={{
              padding: "4px 10px",
              fontSize: "0.74rem",
              borderRadius: "999px",
              background: "rgba(255,255,255,0.06)",
              color: "#e2e8f0",
            }}
          >
            {isPlaying ? <Pause size={12} /> : <Play size={12} />}
            {isPlaying ? "Pause Writing" : "Resume Writing"}
          </button>

          <button
            type="button"
            onClick={() => setRevealedStep(maxSteps)}
            className="btn"
            style={{
              padding: "4px 10px",
              fontSize: "0.74rem",
              borderRadius: "999px",
              background: "rgba(255,255,255,0.06)",
              color: "#e2e8f0",
            }}
          >
            Show All
          </button>

          <button
            type="button"
            onClick={() => {
              setRevealedStep(0);
              setIsPlaying(true);
            }}
            className="btn"
            title="Erase and rewrite from start"
            style={{
              padding: "4px 8px",
              fontSize: "0.74rem",
              borderRadius: "999px",
              background: "rgba(255,255,255,0.06)",
              color: "#e2e8f0",
            }}
          >
            <RotateCcw size={12} />
          </button>
        </div>
      </div>

      {/* Main Slate Board Writing Area */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: "auto",
          padding: "24px 28px",
          display: "flex",
          flexDirection: "column",
          gap: "22px",
          fontFamily: "'Courier New', Courier, monospace", // Chalkboard monospaced feel
          position: "relative",
        }}
      >
        {/* Subtle chalkboard grid lines */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundImage:
              "linear-gradient(rgba(255,255,255,0.015) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.015) 1px, transparent 1px)",
            backgroundSize: "32px 32px",
            pointerEvents: "none",
          }}
        />

        {/* Section 0: Title Chalk Header */}
        <div style={{ position: "relative", borderBottom: "1.5px dashed rgba(255, 255, 255, 0.25)", paddingBottom: "14px" }}>
          <div style={{ fontSize: "0.76rem", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "2px" }}>
            [ LESSON TOPIC // BOARD NOTE ]
          </div>
          <h1
            style={{
              fontSize: "1.65rem",
              color: "#fef08a", // Soft chalk yellow
              fontWeight: 600,
              margin: "4px 0 0 0",
              letterSpacing: "-0.01em",
              textShadow: "0 0 10px rgba(254, 240, 138, 0.2)",
            }}
          >
            {topic || "Interactive Lecture"}
          </h1>
        </div>

        {/* Section 1: Foundation Intuition & Problem Mental Model */}
        {revealedStep >= 1 && (
          <div
            className="reveal"
            style={{
              position: "relative",
              background: "rgba(255, 255, 255, 0.025)",
              border: "1px solid rgba(255, 255, 255, 0.12)",
              borderRadius: "10px",
              padding: "16px 18px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px", color: "#5eead4", fontSize: "0.82rem", fontWeight: 600, marginBottom: "8px" }}>
              <Sparkles size={14} /> STEP 1: FIRST-PRINCIPLES INTUITION
            </div>
            <p style={{ color: "#f1f5f9", fontSize: "0.96rem", lineHeight: 1.7, margin: 0, fontFamily: "var(--font-sans)" }}>
              {explanation}
            </p>
          </div>
        )}

        {/* Section 2: Mathematical Formulation & Variable Breakdown ("What is What") */}
        {revealedStep >= 2 && renderedFormula && (
          <div
            className="reveal"
            style={{
              position: "relative",
              background: "rgba(255, 183, 0, 0.04)",
              border: "1.5px solid rgba(255, 183, 0, 0.35)",
              borderRadius: "12px",
              padding: "18px 20px",
              display: "flex",
              flexDirection: "column",
              gap: "14px",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", color: "#ffb700", fontSize: "0.82rem", fontWeight: 600 }}>
                <BookOpen size={14} /> STEP 2: MATHEMATICAL FORMULATION &amp; INVARIANTS
              </div>
              <span style={{ fontSize: "0.74rem", color: "#cbd5e1" }}>Click any token below for breakdown</span>
            </div>

            {/* Rendered Equation */}
            <div
              style={{
                padding: "14px",
                background: "rgba(0, 0, 0, 0.4)",
                borderRadius: "8px",
                textAlign: "center",
                overflowX: "auto",
                border: "1px solid rgba(255, 183, 0, 0.2)",
              }}
            >
              <span dangerouslySetInnerHTML={{ __html: renderedFormula }} style={{ fontSize: "1.25rem", color: "#ffffff" }} />
            </div>

            {/* Clickable Token Pills */}
            {lineByLine.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                <div style={{ fontSize: "0.76rem", color: "#cbd5e1", fontWeight: 600 }}>
                  CHALK ANNOTATIONS (“WHAT IS WHAT”):
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "8px" }}>
                  {lineByLine.map((line) => {
                    const isSelected = selectedToken?.line_number === line.line_number;
                    return (
                      <div
                        key={line.line_number}
                        onClick={() => setSelectedToken(isSelected ? null : line)}
                        style={{
                          padding: "9px 12px",
                          borderRadius: "8px",
                          background: isSelected ? "rgba(0, 212, 184, 0.16)" : "rgba(0, 0, 0, 0.35)",
                          border: isSelected ? "1.5px solid #00d4b8" : "1px solid rgba(255, 255, 255, 0.1)",
                          cursor: "pointer",
                          transition: "all 150ms ease",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "6px" }}>
                          <span style={{ color: "#fef08a", fontSize: "0.82rem", fontWeight: 600 }}>
                            {line.highlight_token || `Term ${line.line_number}`}:
                          </span>
                          <span style={{ fontSize: "0.7rem", color: "#94a3b8" }}>L{line.line_number}</span>
                        </div>
                        <div style={{ color: "#e2e8f0", fontSize: "0.8rem", marginTop: "3px", lineHeight: 1.45, fontFamily: "var(--font-sans)" }}>
                          {line.what_is_what}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Section 3: Step-by-Step Execution Sequence */}
        {revealedStep >= 3 && steps.length > 0 && (
          <div
            className="reveal"
            style={{
              position: "relative",
              background: "rgba(0, 212, 184, 0.035)",
              border: "1px solid rgba(0, 212, 184, 0.3)",
              borderRadius: "12px",
              padding: "16px 20px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px", color: "#5eead4", fontSize: "0.82rem", fontWeight: 600, marginBottom: "12px" }}>
              <CheckCircle2 size={14} /> STEP 3: LOGICAL EXECUTION SEQUENCE
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              {steps.map((st, i) => (
                <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: "12px", fontSize: "0.92rem", color: "#e2e8f0", fontFamily: "var(--font-sans)" }}>
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      width: "22px",
                      height: "22px",
                      borderRadius: "999px",
                      background: "rgba(0, 212, 184, 0.2)",
                      color: "#5eead4",
                      fontSize: "0.74rem",
                      fontWeight: 700,
                      flexShrink: 0,
                    }}
                  >
                    {i + 1}
                  </span>
                  <span style={{ lineHeight: 1.55 }}>{st}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Section 4: Live Student Doubts Answered on Blackboard */}
        {doubts.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: "12px", marginTop: "6px" }}>
            <div style={{ fontSize: "0.78rem", color: "#fef08a", fontWeight: 600, display: "flex", alignItems: "center", gap: "6px" }}>
              <MessageSquare size={13} /> STUDENT DOUBTS RESOLVED ON BLACKBOARD ({doubts.length})
            </div>
            {doubts.map((d) => (
              <div
                key={d.id}
                className="reveal"
                style={{
                  background: "rgba(254, 240, 138, 0.06)",
                  border: "1.5px dashed rgba(254, 240, 138, 0.45)",
                  borderRadius: "10px",
                  padding: "14px 18px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "8px",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <HelpCircle size={14} color="#fef08a" />
                  <span style={{ color: "#fef08a", fontWeight: 600, fontSize: "0.88rem" }}>
                    Student Question: &ldquo;{d.question}&rdquo;
                  </span>
                </div>
                <div style={{ color: "#f8fafc", fontSize: "0.9rem", lineHeight: 1.6, fontFamily: "var(--font-sans)", paddingLeft: "22px" }}>
                  <strong>Teacher Note:</strong> {d.answer}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Bottom anchor for auto-scroll */}
        <div ref={boardBottomRef} />
      </div>

      {/* Interactive Chalkboard Bottom Tray: Student Doubt Box & Quick Prompts */}
      <div
        style={{
          background: "#1c140f", // Dark oak chalk tray
          borderTop: "3px solid #3d2b1f",
          padding: "12px 18px",
          display: "flex",
          flexDirection: "column",
          gap: "10px",
        }}
      >
        {/* Quick-Ask Doubt Prompts */}
        <div style={{ display: "flex", alignItems: "center", gap: "8px", overflowX: "auto", paddingBottom: "2px" }}>
          <span style={{ fontSize: "0.72rem", color: "#cbd5e1", whiteSpace: "nowrap" }}>
            Quick Doubts:
          </span>
          <button
            type="button"
            onClick={() => handleDoubtSubmit("What is the intuitive mental model behind this formula?")}
            style={{
              padding: "4px 10px",
              borderRadius: "999px",
              background: "rgba(255,255,255,0.05)",
              border: "1px solid rgba(255,255,255,0.12)",
              color: "#cbd5e1",
              fontSize: "0.74rem",
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >
            🙋 What is the intuition?
          </button>
          <button
            type="button"
            onClick={() => handleDoubtSubmit("What happens at edge cases if this variable is zero or negative?")}
            style={{
              padding: "4px 10px",
              borderRadius: "999px",
              background: "rgba(255,255,255,0.05)",
              border: "1px solid rgba(255,255,255,0.12)",
              color: "#cbd5e1",
              fontSize: "0.74rem",
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >
            🙋 What happens at edge cases?
          </button>
          <button
            type="button"
            onClick={() => handleDoubtSubmit("Can you give a practical real-world production example?")}
            style={{
              padding: "4px 10px",
              borderRadius: "999px",
              background: "rgba(255,255,255,0.05)",
              border: "1px solid rgba(255,255,255,0.12)",
              color: "#cbd5e1",
              fontSize: "0.74rem",
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >
            🙋 Real-world example?
          </button>
        </div>

        {/* Student Doubt Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleDoubtSubmit();
          }}
          style={{ display: "flex", gap: "8px", alignItems: "center" }}
        >
          <div style={{ position: "relative", flex: 1 }}>
            <input
              value={doubtInput}
              onChange={(e) => setDoubtInput(e.target.value)}
              placeholder="Ask a doubt directly to the teacher (e.g. 'Why do we divide by this term?')..."
              style={{
                width: "100%",
                padding: "10px 14px",
                borderRadius: "8px",
                background: "#0c0e12",
                border: "1px solid #4a3424",
                color: "#f8fafc",
                fontSize: "0.88rem",
                fontFamily: "var(--font-sans)",
                outline: "none",
              }}
            />
          </div>
          <button
            type="submit"
            disabled={!doubtInput.trim() || isAskingDoubt}
            className="btn btn-primary"
            style={{ padding: "10px 18px", borderRadius: "8px", whiteSpace: "nowrap" }}
          >
            <Send size={14} /> {isAskingDoubt ? "Teacher Writing…" : "Ask Doubt"}
          </button>
        </form>
      </div>
    </div>
  );
}
