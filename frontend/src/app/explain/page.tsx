"use client";

import React, { useMemo, useState } from "react";
import { PenTool, RotateCcw, Send, Sigma } from "lucide-react";
import { BoardStepRenderer } from "@/components/board/BoardStepRenderer";
import type { Beat } from "@/hooks/useBoardStepController";
import {
  CheckStatus,
  ExplainLevel,
  Explanation,
  MathSolution,
  explainOnBoard,
  solveMath,
} from "@/lib/explainApi";
import { MentorHeader, StatusMessage, inputStyle, labelStyle, pageStyle } from "@/components/mentor/MentorUi";

type Mode = "topic" | "math";

const TOPIC_EXAMPLES = ["photosynthesis", "supply and demand", "the French Revolution", "recursion in Python", "Newton's second law"];
const MATH_EXAMPLES = ["solve 2x + 3 = 11", "differentiate x^2 sin(x)", "expand (x + 1)^2", "solve x^2 - 5x + 6 = 0"];

const GREEN = "#0f766e";
const RED = "#b91c1c";
const GREY = "#475569";

/** Turn an explanation into beats: one beat per step, with its writes and formulas. */
function topicBeats(lesson: Explanation): Beat[] {
  return lesson.steps.map((step, i) => ({
    beat_number: i + 1,
    title: step.title,
    narration: step.narration,
    ops: [
      ...step.writes.map((text, j) => ({ op: "write", id: `s${i}-w${j}`, x: 0, y: 0, text })),
      ...step.formulas.map((latex, j) => ({ op: "latex", id: `s${i}-f${j}`, x: 0, y: 0, latex })),
    ],
    pause_after: true,
    math_validated: true,
  })) as unknown as Beat[];
}

function checkLine(status: CheckStatus, detail: string | null, first: boolean): { text: string; color: string } {
  if (first || status === "start") return { text: "Given: the problem as written", color: GREY };
  if (status === "verified") return { text: "✓ Checked: this follows from the step before", color: GREEN };
  if (status === "mismatch") return { text: `✗ Does not follow from the step before${detail ? ` (${detail})` : ""}`, color: RED };
  return { text: "? Could not check this step automatically", color: GREY };
}

/** Turn a checked maths solution into beats: formula, note, and the check result for each step. */
function mathBeats(solution: MathSolution): Beat[] {
  const beats = solution.steps.map((step, i) => {
    const line = checkLine(step.check, step.check_detail, i === 0);
    return {
      beat_number: i + 1,
      title: step.note || `Step ${i + 1}`,
      narration: step.note || "",
      ops: [
        { op: "latex", id: `m${i}-l`, x: 0, y: 0, latex: step.latex },
        { op: "write", id: `m${i}-w`, x: 0, y: 0, text: line.text, color: line.color },
      ],
      pause_after: true,
      math_validated: true,
    };
  });
  if (solution.final_answer_latex) {
    const finalLine =
      solution.final_check === "verified"
        ? { text: "✓ Checked against the last step", color: GREEN }
        : solution.final_check === "mismatch"
          ? { text: "✗ The final answer does not match the last step", color: RED }
          : { text: "? Could not check the final answer automatically", color: GREY };
    beats.push({
      beat_number: beats.length + 1,
      title: "Final answer",
      narration: "",
      ops: [
        { op: "latex", id: "final-l", x: 0, y: 0, latex: solution.final_answer_latex },
        { op: "write", id: "final-w", x: 0, y: 0, text: finalLine.text, color: finalLine.color },
      ],
      pause_after: true,
      math_validated: true,
    });
  }
  return beats as unknown as Beat[];
}

export default function ExplainPage() {
  const [mode, setMode] = useState<Mode>("topic");
  const [input, setInput] = useState("");
  const [level, setLevel] = useState<ExplainLevel>("beginner");
  const [lesson, setLesson] = useState<Explanation | null>(null);
  const [solution, setSolution] = useState<MathSolution | null>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);
  const [runId, setRunId] = useState(0);

  const beats = useMemo(() => {
    if (solution) return mathBeats(solution);
    if (lesson) return topicBeats(lesson);
    return [];
  }, [lesson, solution]);
  const current = beats[index] ?? null;
  const title = solution?.title ?? lesson?.title ?? "";

  const switchMode = (next: Mode) => {
    setMode(next);
    setInput("");
    setMessage("");
    setIsError(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = input.trim();
    if (clean.length < 3 || busy) return;
    setBusy(true);
    setMessage("");
    setIsError(false);
    try {
      if (mode === "math") {
        const result = await solveMath(clean, level);
        setSolution(result);
        setLesson(null);
        setMessage(
          `Working ready: ${result.verified_count} of ${result.total_checks} checks passed by the maths engine. ` +
            "Press “Next step” to draw each line."
        );
      } else {
        const result = await explainOnBoard(clean, level);
        setLesson(result);
        setSolution(null);
        setMessage(`Lesson ready: ${result.steps.length} steps. Press “Next step” to draw each one.`);
      }
      setIndex(0);
      setRunId((n) => n + 1);
    } catch (err: unknown) {
      setLesson(null);
      setSolution(null);
      setIsError(true);
      setMessage(err instanceof Error ? err.message : "Could not create the lesson.");
    } finally {
      setBusy(false);
    }
  };

  const restart = () => {
    setIndex(0);
    setRunId((n) => n + 1);
  };

  const hasBoard = beats.length > 0;
  const examples = mode === "math" ? MATH_EXAMPLES : TOPIC_EXAMPLES;

  return (
    <div className="container" style={pageStyle}>
      <MentorHeader
        badge="BOARD EXPLAINER"
        icon={mode === "math" ? <Sigma size={12} /> : <PenTool size={12} />}
        title={mode === "math" ? "Solve maths" : "Explain any topic"}
        accent={mode === "math" ? "step by step" : "on the board"}
        subtitle={
          mode === "math"
            ? "Type a maths problem. The tutor writes every line of the working on the board, and each step is checked by a maths engine."
            : "Type any subject. The tutor writes each idea on a whiteboard, one step at a time, and explains it in plain words."
        }
      />

      <div style={{ display: "flex", gap: "8px", marginBottom: "1rem" }} role="tablist" aria-label="Board mode">
        <button type="button" role="tab" aria-selected={mode === "topic"} className={mode === "topic" ? "btn btn-primary" : "btn"} onClick={() => switchMode("topic")}>
          <PenTool size={14} /> Explain a topic
        </button>
        <button type="button" role="tab" aria-selected={mode === "math"} className={mode === "math" ? "btn btn-primary" : "btn"} onClick={() => switchMode("math")}>
          <Sigma size={14} /> Solve a maths problem
        </button>
      </div>

      <form onSubmit={handleSubmit} className="card" style={{ padding: "1.1rem 1.25rem", marginBottom: "1.25rem" }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 180px auto", gap: "0.75rem", alignItems: "end" }}>
          <div>
            <label htmlFor="explain-input" style={labelStyle}>
              {mode === "math" ? "Maths problem" : "What should the tutor explain?"}
            </label>
            <input
              id="explain-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              maxLength={300}
              placeholder={mode === "math" ? "e.g. solve 2x + 3 = 11" : "e.g. photosynthesis, supply and demand"}
              style={inputStyle}
            />
          </div>
          <div>
            <label htmlFor="explain-level" style={labelStyle}>Level</label>
            <select id="explain-level" value={level} onChange={(e) => setLevel(e.target.value as ExplainLevel)} style={inputStyle}>
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
            </select>
          </div>
          <button type="submit" className="btn btn-primary" disabled={busy || input.trim().length < 3}>
            <Send size={14} /> {busy ? "Working…" : mode === "math" ? "Solve on the board" : "Explain on the board"}
          </button>
        </div>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "0.9rem" }}>
          {examples.map((ex) => (
            <button key={ex} type="button" className="btn" style={{ fontSize: "0.8rem" }} onClick={() => setInput(ex)}>
              {ex}
            </button>
          ))}
        </div>
      </form>

      <StatusMessage message={message} error={isError} />

      {hasBoard ? (
        <section aria-label="Lesson on the whiteboard" style={{ marginTop: "0.5rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem", gap: "1rem", flexWrap: "wrap" }}>
            <h2 className="font-serif" style={{ fontSize: "1.5rem", fontWeight: 400 }}>{title}</h2>
            <button type="button" className="btn" onClick={restart}>
              <RotateCcw size={14} /> Restart
            </button>
          </div>
          <BoardStepRenderer
            key={runId}
            beat={current}
            isLoading={false}
            isPaused={paused}
            userWaitingForClick={current !== null}
            currentProgress={current ? `Step ${index + 1} of ${beats.length}` : "Lesson complete"}
            onAdvance={() => setIndex((i) => Math.min(i + 1, beats.length))}
            onPauseToggle={setPaused}
          />
        </section>
      ) : (
        <div className="card" style={{ padding: "1.5rem", color: "var(--fg-muted)" }}>
          {mode === "math"
            ? "Type a maths problem above. The working will be written here, line by line."
            : "Type a topic above. The whiteboard will draw the lesson here."}
        </div>
      )}
    </div>
  );
}
