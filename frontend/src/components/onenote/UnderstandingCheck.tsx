"use client";

import React, { useState } from "react";
import { CheckCircle2, ListChecks, XCircle } from "lucide-react";
import { ExplainLevel, GradeResult, QuizQuestion, gradeAnswer, makeUnderstandingCheck } from "@/lib/explainApi";
import { STUDIO } from "@/components/onenote/studioTheme";

/** Read the text and formulas currently on the board, top to bottom. */
function readBoardText(): string[] {
  try {
    const items = (window.eduBoard?.run("list_ink")?.items ?? []) as unknown as Array<Record<string, unknown>>;
    return items
      .map((it) => String(it.latex ?? it.label ?? "").trim())
      .filter((t) => t.length > 1 && t !== "line" && t !== "rect" && t !== "path" && t !== "arrow");
  } catch {
    return [];
  }
}

/**
 * "Check my understanding": three questions on the lesson on the board.
 * Maths answers are graded by symbolic equivalence on the server (SymPy), so "4", "x = 4" and "8/2" all count.
 */
export function UnderstandingCheck({ topic, level, enabled }: { topic: string; level: ExplainLevel; enabled: boolean }) {
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [results, setResults] = useState<Record<number, GradeResult>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const start = async () => {
    setBusy(true);
    setError("");
    setResults({});
    setAnswers({});
    try {
      setQuestions(await makeUnderstandingCheck(topic || "the lesson on the board", readBoardText(), level));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not make questions.");
    } finally {
      setBusy(false);
    }
  };

  const check = async (i: number, choiceIndex = -1) => {
    try {
      const res = await gradeAnswer(questions[i], answers[i] ?? "", choiceIndex);
      setResults((prev) => ({ ...prev, [i]: res }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not check that answer.");
    }
  };

  const score = Object.values(results).filter((r) => r.correct).length;

  return (
    <div className="no-print" style={{ padding: "9px", borderBottom: `1px solid ${STUDIO.chromeBorder}`, display: "grid", gap: "8px" }} aria-label="Check my understanding">
      <button
        type="button"
        onClick={start}
        disabled={!enabled || busy}
        className="learn-chip"
        style={{ justifySelf: "start", display: "inline-flex", alignItems: "center", gap: "6px", opacity: !enabled || busy ? 0.6 : 1 }}
        title={enabled ? "Three quick questions on this lesson" : "Start a lesson first"}
      >
        <ListChecks size={14} /> {busy ? "Writing questions…" : questions.length ? "New questions" : "Check my understanding"}
      </button>
      {error ? <span role="alert" style={{ fontSize: "0.76rem", color: "#fca5a5" }}>{error}</span> : null}
      {questions.map((q, i) => {
        const r = results[i];
        return (
          <div key={i} style={{ display: "grid", gap: "5px", padding: "8px", borderRadius: "8px", border: `1px solid ${STUDIO.chromeBorder}`, background: "#0b0e16" }}>
            <span style={{ fontSize: "0.8rem", color: STUDIO.text }}>{i + 1}. {q.question}</span>
            {q.kind === "choice" ? (
              <div style={{ display: "flex", flexWrap: "wrap", gap: "5px" }}>
                {q.choices.map((c, ci) => (
                  <button key={ci} type="button" className="learn-chip" onClick={() => check(i, ci)} aria-label={`Answer ${c}`}>
                    {c}
                  </button>
                ))}
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void check(i);
                }}
                style={{ display: "flex", gap: "5px" }}
              >
                <input
                  value={answers[i] ?? ""}
                  onChange={(e) => setAnswers((prev) => ({ ...prev, [i]: e.target.value }))}
                  placeholder="Your answer, e.g. x = 4"
                  aria-label={`Answer to question ${i + 1}`}
                  style={{ flex: 1, minWidth: 0, background: "#090b12", border: `1px solid ${STUDIO.chromeBorder}`, borderRadius: "6px", padding: "5px 7px", color: STUDIO.text, fontSize: "0.8rem" }}
                />
                <button type="submit" className="learn-chip">Check</button>
              </form>
            )}
            {r ? (
              <span style={{ display: "flex", gap: "5px", alignItems: "flex-start", fontSize: "0.76rem", color: r.correct ? "#86efac" : "#fca5a5" }}>
                {r.correct ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                <span>
                  {r.correct ? "Correct." : `Not quite. Answer: ${r.expected}.`} {r.why}
                  {r.method === "sympy" ? " (checked with SymPy)" : ""}
                </span>
              </span>
            ) : null}
          </div>
        );
      })}
      {questions.length > 0 && Object.keys(results).length === questions.length ? (
        <span style={{ fontSize: "0.8rem", color: STUDIO.accentBright }}>
          You got {score} of {questions.length}. {score === questions.length ? "Great work." : "Ask Ashwin about the one you missed."}
        </span>
      ) : null}
    </div>
  );
}
