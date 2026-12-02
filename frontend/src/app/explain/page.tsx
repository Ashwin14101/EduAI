"use client";

import React, { useEffect, useMemo, useState } from "react";
import { FastForward, FileText, PenTool, RotateCcw, Send, Sigma } from "lucide-react";
import { BoardStepRenderer } from "@/components/board/BoardStepRenderer";
import { HandLine, HandMathBoard } from "@/components/board/HandMathBoard";
import { OneNoteBoard } from "@/components/onenote/OneNoteBoard";
import type { Beat } from "@/hooks/useBoardStepController";
import { CheckStatus, ExplainLevel, Explanation, MathSolution, explainOnBoard, explainPdf, solveMath } from "@/lib/explainApi";
import { MentorHeader, StatusMessage, inputStyle, labelStyle, pageStyle } from "@/components/mentor/MentorUi";

type Mode = "topic" | "math" | "pdf";

// Must match MAX_UPLOAD_BYTES in backend/app/explainer/pdf_lesson.py.
const MAX_PDF_BYTES = 10 * 1024 * 1024;

const AUTO_WRITE_MS = 3000;
const TOPIC_EXAMPLES = ["photosynthesis", "supply and demand", "the French Revolution", "recursion in Python", "Newton's second law"];
const MATH_EXAMPLES = ["solve 2x + 3 = 11", "solve x^2 - 5x + 6 = 0", "differentiate x^2 sin(x)", "expand (x + 1)^2", "sketch y = x^2 - 4x"];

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

/** The working as lines on the pencil board, with the plot and the answer in order. */
function mathLines(solution: MathSolution): { lines: HandLine[]; notes: string[] } {
  const lines: HandLine[] = [];
  const notes: string[] = [];
  solution.steps.forEach((step, i) => {
    const written = step.latex
      ? { latex: step.latex, text: undefined }
      : { latex: undefined, text: step.text || step.note };
    lines.push({
      kind: i === 0 ? "given" : "step",
      ...written,
      op: i === 0 ? undefined : step.op || undefined,
      check: i === 0 ? "start" : (step.check as CheckStatus),
    });
    notes.push(step.note || (i === 0 ? "The problem as written." : ""));
  });
  if (solution.figure) {
    const f = solution.figure;
    lines.splice(1, 0, {
      kind: "figure",
      figure: { kind: f.kind, points: f.points, radius: f.radius, labels: f.labels, sides: f.sides },
    });
    notes.splice(1, 0, "Draw the figure first, then label it.");
  }
  if (solution.plot && solution.plot.points.length > 1) {
    const p = solution.plot;
    lines.push({
      kind: "plot",
      plot: { points: p.points, xMin: p.x_min, xMax: p.x_max, yMin: p.y_min, yMax: p.y_max, label: p.label || p.expression_latex },
    });
    notes.push("Sketch the graph: draw the axes, then the curve through the plotted points.");
  }
  if (solution.final_answer_latex) {
    lines.push({ kind: "answer", latex: solution.final_answer_latex, check: solution.final_check });
    notes.push("Final answer.");
  }
  return { lines, notes };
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
  const [autoPlay, setAutoPlay] = useState(false);
  const [pdfFile, setPdfFile] = useState<File | null>(null);

  const topicItems = useMemo(() => (lesson ? topicBeats(lesson) : []), [lesson]);
  const math = useMemo(() => (solution ? mathLines(solution) : null), [solution]);
  const current = !solution && topicItems[index] ? topicItems[index] : null;
  // The steps written so far, for the board and the page list.
  const topicHistory = useMemo(() => topicItems.slice(0, index + 1), [topicItems, index]);
  const topicPages = useMemo(() => topicItems.map((b, i) => ({ title: b.title || `Step ${i + 1}` })), [topicItems]);
  const mathPages = useMemo(
    () => (math ? math.lines.map((_, i) => ({ title: `Line ${i + 1}`, note: (math.notes[i] || "").slice(0, 60) })) : []),
    [math]
  );
  const title = solution?.title ?? lesson?.title ?? "";

  const switchMode = (next: Mode) => {
    setMode(next);
    setInput("");
    setPdfFile(null);
    setMessage("");
    setIsError(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = input.trim();
    if (mode === "pdf" ? !pdfFile || busy : clean.length < 3 || busy) return;
    setBusy(true);
    setMessage("");
    setIsError(false);
    try {
      if (mode === "pdf" && pdfFile) {
        const result = await explainPdf(pdfFile, level);
        setLesson(result);
        setSolution(null);
        const skipped =
          result.chunks_explained < result.chunks_attempted
            ? ` ${result.chunks_attempted - result.chunks_explained} section(s) could not be explained and were left out.`
            : "";
        const longer =
          result.chunks_total > result.chunks_attempted
            ? " The PDF is longer than the reading limit, so its later sections were not read."
            : "";
        setMessage(
          `Read ${result.source}: explained ${result.chunks_explained} of ${result.chunks_attempted} sections, ` +
            `covering pages ${result.pages_covered.join(", ")} of ${result.pages_total}.${skipped}${longer} ` +
            "Press Next or Space to write each section."
        );
      } else if (mode === "math") {
        const result = await solveMath(clean, level);
        setSolution(result);
        setLesson(null);
        setMessage(
          `Working ready: ${result.verified_count} of ${result.total_checks} checks passed by the maths engine. ` +
            "Press Next line, or Auto-write to watch it."
        );
      } else {
        const result = await explainOnBoard(clean, level);
        setLesson(result);
        setSolution(null);
        setMessage(`Lesson ready: ${result.steps.length} steps. Press Next or Space to write each step, or Auto-play to watch it.`);
      }
      setIndex(0);
      setPaused(false);
      setAutoPlay(false);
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

  const hasBoard = solution !== null || lesson !== null;
  const examples = mode === "math" ? MATH_EXAMPLES : TOPIC_EXAMPLES;
  const submitDisabled = mode === "pdf" ? !pdfFile || busy : busy || input.trim().length < 3;
  const lineCount = math ? math.lines.length : topicItems.length;
  const finished = index >= lineCount;

  // Auto-write: the board writes each line, pauses, then moves on, like a teacher working.
  useEffect(() => {
    if (!autoPlay || !solution) return;
    if (index >= lineCount) {
      setAutoPlay(false);
      return;
    }
    const id = window.setTimeout(() => setIndex((i) => Math.min(i + 1, lineCount)), AUTO_WRITE_MS);
    return () => window.clearTimeout(id);
  }, [autoPlay, index, lineCount, solution]);


  return (
    <div className="container" style={pageStyle}>
      <MentorHeader
        badge="BOARD EXPLAINER"
        icon={mode === "math" ? <Sigma size={12} /> : <PenTool size={12} />}
        title={mode === "math" ? "Solve maths" : mode === "pdf" ? "Explain a PDF" : "Explain any topic"}
        accent={mode === "math" ? "on the board" : "on the board"}
        subtitle={
          mode === "math"
            ? "Type a maths problem. The tutor writes the working line by line in pencil, with the operation in blue in the margin, and checks each line."
            : mode === "pdf"
              ? "Upload a PDF. The tutor reads it and writes an explanation of each section on the whiteboard, with the pages it comes from."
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
        <button type="button" role="tab" aria-selected={mode === "pdf"} className={mode === "pdf" ? "btn btn-primary" : "btn"} onClick={() => switchMode("pdf")}>
          <FileText size={14} /> Explain a PDF
        </button>
      </div>

      <form onSubmit={handleSubmit} className="card" style={{ padding: "1.1rem 1.25rem", marginBottom: "1.25rem" }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 180px auto", gap: "0.75rem", alignItems: "end" }}>
          <div>
            {mode === "pdf" ? (
              <>
                <label htmlFor="explain-pdf" style={labelStyle}>PDF to explain (up to 10 MB)</label>
                <input
                  id="explain-pdf"
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null;
                    if (file && file.size > MAX_PDF_BYTES) {
                      setPdfFile(null);
                      setIsError(true);
                      setMessage("This PDF is larger than 10 MB. Choose a smaller file.");
                      return;
                    }
                    setPdfFile(file);
                    setMessage("");
                    setIsError(false);
                  }}
                  style={inputStyle}
                />
              </>
            ) : (
              <>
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
              </>
            )}
          </div>
          <div>
            <label htmlFor="explain-level" style={labelStyle}>Level</label>
            <select id="explain-level" value={level} onChange={(e) => setLevel(e.target.value as ExplainLevel)} style={inputStyle}>
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
            </select>
          </div>
          <button type="submit" className="btn btn-primary" disabled={submitDisabled}>
            <Send size={14} /> {busy ? "Working…" : mode === "math" ? "Solve on the board" : mode === "pdf" ? "Explain PDF on the board" : "Explain on the board"}
          </button>
        </div>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "0.9rem" }}>
          {mode !== "pdf" && examples.map((ex) => (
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
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              {solution ? (
                <>
                  <button type="button" className="btn btn-primary" disabled={finished} onClick={() => setIndex(lineCount)}>
                    <FastForward size={14} /> Show all
                  </button>
                  <button type="button" className="btn btn-primary" disabled={finished && !autoPlay} onClick={() => setAutoPlay((v) => !v)}>
                    {autoPlay ? "❚❚ Pause writing" : "▶ Auto-write"}
                  </button>
                  <button type="button" className="btn" disabled={finished || autoPlay} onClick={() => setIndex((i) => Math.min(i + 1, lineCount))}>
                    Next line →
                  </button>
                </>
              ) : (
                <button type="button" className="btn btn-primary" disabled={!current} onClick={() => setAutoPlay((v) => !v)} title="Move on by itself after each step">
                  {autoPlay && current ? "❚❚ Stop auto-play" : "▶ Auto-play"}
                </button>
              )}
              <button type="button" className="btn" onClick={restart}>
                <RotateCcw size={14} /> Restart
              </button>
            </div>
          </div>

          {solution && math ? (
            <>
              <OneNoteBoard key={runId} pages={mathPages} selected={index} onSelect={setIndex} pagesLabel="Working">
                <HandMathBoard lines={math.lines} index={index} />
              </OneNoteBoard>
              <div className="card" style={{ padding: "0.9rem 1.1rem", marginTop: "0.75rem", color: "var(--fg)" }} aria-live="polite">
                {finished
                  ? "Done: the question is solved and every line is on the board."
                  : math.notes[index] || "Writing…"}
              </div>
            </>
          ) : (
            <OneNoteBoard key={runId} pages={topicPages} selected={index} onSelect={setIndex} pagesLabel="Steps">
              <BoardStepRenderer
                embedded
                history={topicHistory}
                autoAdvance={autoPlay && current !== null}
                beat={current}
                isLoading={false}
                isPaused={paused}
                userWaitingForClick={current !== null}
                currentProgress={current ? `Step ${index + 1} of ${topicItems.length}` : "Lesson complete"}
                onAdvance={() => setIndex((i) => Math.min(i + 1, topicItems.length))}
                onPauseToggle={setPaused}
              />
            </OneNoteBoard>
          )}
        </section>
      ) : (
        <div className="card" style={{ padding: "1.5rem", color: "var(--fg-muted)" }}>
          {mode === "math"
            ? "Type a maths problem above. The working will be written here, line by line."
            : mode === "pdf"
              ? "Choose a PDF above. The whiteboard will explain its sections here, one step at a time."
              : "Type a topic above. The whiteboard will draw the lesson here."}
        </div>
      )}
    </div>
  );
}
