"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Box,
  Calculator,
  FileText,
  MessageSquare,
  PenTool,
  Sparkles,
  CheckCircle2,
} from "lucide-react";

const TOUR_STEPS = [
  {
    id: 1,
    icon: MessageSquare,
    title: "1. Ask Anything in Plain English",
    summary:
      "Start with what actually confuses you — homework, a Python loop, calculus, or physics. Nothing opens or clutters your screen until you ask.",
    previewBadge: "Conversational Start",
    previewPrompt: "“Why does gradient descent overshoot when learning rate is high?”",
    previewResponse:
      "Imagine walking downhill in fog: taking giant strides makes you jump across the valley onto the opposite slope instead of settling at the bottom.",
  },
  {
    id: 2,
    icon: Box,
    title: "2. The Right Visual Opens Automatically",
    summary:
      "Ask about curves or surfaces and an interactive 3D landscape opens. Ask about architectures or workflows and a clean Excalidraw diagram draws itself.",
    previewBadge: "Auto-Selected Visual",
    previewPrompt: "Opens 3D Visual Explorer OR Chalkboard Diagram",
    previewResponse:
      "Drag in 3D, slide learning rate η smoothly, or circle anything drawn on the whiteboard to ask why.",
  },
  {
    id: 3,
    icon: Calculator,
    title: "3. Check Your Work Without Spoilers",
    summary:
      "Instead of dumping answers, EduAI checks your algebraic or Python steps accurately and guides you with 3 gentle hint levels.",
    previewBadge: "Anti-Spoiler Hints",
    previewPrompt: "Student typed: 3x + 5  (for d/dx of 3x² + 5x)",
    previewResponse:
      "Hint 1/3: Check the power rule exponent on your first term — remember to bring down the 2 before reducing the power.",
  },
  {
    id: 4,
    icon: FileText,
    title: "4. Study Straight From Your Own PDFs",
    summary:
      "Upload lecture slides or chapter PDFs in Study Library. EduAI cites exact page numbers when answering your questions.",
    previewBadge: "Cited Answers",
    previewPrompt: "Attached Notes: Lecture_04_Calculus.pdf",
    previewResponse:
      "Answered directly from Page 7 (“Chain Rule Intuition”) with matching examples ready to practice.",
  },
];

export default function AboutPage() {
  const [activeStep, setActiveStep] = useState<number>(1);
  const current = TOUR_STEPS.find((s) => s.id === activeStep) || TOUR_STEPS[0];

  return (
    <div className="container" style={{ maxWidth: "1060px", paddingTop: "3.5rem", paddingBottom: "5rem" }}>
      <header className="section-header reveal reveal-1" style={{ textAlign: "center", marginBottom: "3.5rem" }}>
        <span className="section-label">How EduAI Works</span>
        <h1 className="section-title">
          Built Around <span className="accent">How Humans Actually Learn</span>
        </h1>
        <p style={{ color: "var(--fg-muted)", fontSize: "1.08rem", maxWidth: "600px", margin: "0.75rem auto 0" }}>
          Click each step below to see how EduAI turns questions into clear mental models without overwhelming you.
        </p>
      </header>

      {/* Interactive 2-Side Walkthrough */}
      <div className="studio-bottom-grid reveal reveal-2" style={{ alignItems: "stretch", marginBottom: "4rem" }}>
        {/* Left: Interactive Step Selector */}
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          {TOUR_STEPS.map((step) => {
            const Icon = step.icon;
            const selected = step.id === activeStep;
            return (
              <button
                key={step.id}
                onClick={() => setActiveStep(step.id)}
                className="card"
                style={{
                  textAlign: "left",
                  padding: "1.25rem 1.4rem",
                  cursor: "pointer",
                  border: selected ? "1px solid var(--accent-bright)" : "1px solid var(--border)",
                  background: selected ? "rgba(255, 183, 0, 0.08)" : "var(--surface)",
                  transform: selected ? "translateX(6px)" : "none",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "6px" }}>
                  <Icon size={18} color={selected ? "var(--accent-bright)" : "var(--fg-muted)"} />
                  <h3 style={{ fontSize: "1rem", fontWeight: 600, color: "var(--fg)" }}>{step.title}</h3>
                </div>
                <p style={{ fontSize: "0.86rem", color: "var(--fg-muted)", lineHeight: 1.55 }}>{step.summary}</p>
              </button>
            );
          })}
        </div>

        {/* Right: Animated Live Preview Stage */}
        <div
          className="card"
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: "2rem",
            background: "linear-gradient(155deg, rgba(20, 23, 32, 0.94), rgba(10, 12, 16, 0.96))",
            border: "1px solid var(--border-strong)",
            gap: "1.5rem",
          }}
        >
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.5rem" }}>
              <span className="badge badge-amber float-gentle">
                <Sparkles size={12} /> {current.previewBadge}
              </span>
              <span style={{ fontSize: "0.78rem", color: "var(--fg-dim)" }}>Step {current.id} of 4</span>
            </div>

            {/* Simulated Prompt Bubble */}
            <div
              key={`p_${current.id}`}
              className="reveal reveal-1"
              style={{
                padding: "14px 18px",
                borderRadius: "14px",
                background: "rgba(255, 183, 0, 0.12)",
                border: "1px solid rgba(255, 183, 0, 0.25)",
                color: "var(--fg)",
                fontSize: "0.98rem",
                fontWeight: 500,
                marginBottom: "1.25rem",
              }}
            >
              {current.previewPrompt}
            </div>

            {/* Simulated AI Response Card */}
            <div
              key={`r_${current.id}`}
              className="reveal reveal-2"
              style={{
                padding: "18px",
                borderRadius: "14px",
                background: "rgba(255, 255, 255, 0.035)",
                border: "1px solid var(--border)",
                display: "flex",
                flexDirection: "column",
                gap: "12px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px", color: "var(--teal)", fontSize: "0.86rem", fontWeight: 600 }}>
                <CheckCircle2 size={16} /> EduAI Response
              </div>
              <p style={{ fontSize: "0.95rem", color: "var(--fg)", lineHeight: 1.65 }}>
                {current.previewResponse}
              </p>
            </div>
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: "1rem", borderTop: "1px solid var(--border)" }}>
            <div style={{ display: "flex", gap: "6px" }}>
              {TOUR_STEPS.map((s) => (
                <button
                  key={s.id}
                  onClick={() => setActiveStep(s.id)}
                  aria-label={`Step ${s.id}`}
                  style={{
                    width: s.id === activeStep ? "24px" : "8px",
                    height: "8px",
                    borderRadius: "999px",
                    border: "none",
                    background: s.id === activeStep ? "var(--accent-bright)" : "var(--border-strong)",
                    cursor: "pointer",
                    transition: "all 220ms ease",
                  }}
                />
              ))}
            </div>

            <Link href="/" className="btn btn-primary" style={{ borderRadius: "999px" }}>
              Try Asking a Question <ArrowRight size={14} />
            </Link>
          </div>
        </div>
      </div>

      {/* Bottom Simple Tool Strip */}
      <div className="grid-3 reveal reveal-3">
        <div className="card">
          <PenTool size={20} color="var(--accent-bright)" style={{ marginBottom: "0.75rem" }} />
          <h4 className="font-serif" style={{ fontSize: "1.2rem", marginBottom: "0.35rem" }}>Circle-to-Ask Board</h4>
          <p style={{ fontSize: "0.86rem", color: "var(--fg-muted)" }}>
            Draw or highlight anything on the Excalidraw whiteboard and ask why it works that way.
          </p>
        </div>
        <div className="card">
          <Box size={20} color="var(--teal)" style={{ marginBottom: "0.75rem" }} />
          <h4 className="font-serif" style={{ fontSize: "1.2rem", marginBottom: "0.35rem" }}>Interactive 3D Plots</h4>
          <p style={{ fontSize: "0.86rem", color: "var(--fg-muted)" }}>
            Explore derivatives, valleys, and optimization step size directly in smooth 3D WebGL.
          </p>
        </div>
        <div className="card">
          <Calculator size={20} color="var(--accent-bright)" style={{ marginBottom: "0.75rem" }} />
          <h4 className="font-serif" style={{ fontSize: "1.2rem", marginBottom: "0.35rem" }}>Safe Code &amp; Math Checks</h4>
          <p style={{ fontSize: "0.86rem", color: "var(--fg-muted)" }}>
            Symbolic equation checking and Python sandboxes verify your work accurately every time.
          </p>
        </div>
      </div>
    </div>
  );
}
