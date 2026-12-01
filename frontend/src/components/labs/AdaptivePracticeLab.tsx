"use client";

import React, { useEffect, useState } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";
import {
  Calculator,
  Terminal,
  Play,
  CheckCircle2,
  XCircle,
  Sparkles,
  Bookmark,
  RefreshCw,
} from "lucide-react";
import {
  BanditProblemResponse,
  fetchNextBanditProblemApi,
  MathVerifyMode,
  MathVerifyResponse,
  PythonRunResponse,
  recordBanditAttemptApi,
  runJailedPythonApi,
  verifyMathStepApi,
} from "@/lib/api";

export interface AdaptivePracticeLabProps {
  mode: "math" | "python";
  customPrompt?: string;
  customExpectedLatex?: string;
  customVerifyMode?: MathVerifyMode;
  customPythonCode?: string;
  onPinFormula?: (latex: string) => void;
}

const MATH_KEYS = [
  { label: "x²", insert: "^2" },
  { label: "a/b", insert: "\\frac{}{}" },
  { label: "√", insert: "\\sqrt{}" },
  { label: "∫", insert: "\\int " },
  { label: "î", insert: "\\hat{i}" },
  { label: "ĵ", insert: "\\hat{j}" },
  { label: "k̂", insert: "\\hat{k}" },
  { label: "+ C", insert: " + C" },
  { label: "π", insert: "\\pi " },
];

const TOPIC_OPTIONS = [
  { id: "all", label: "Adaptive Mix" },
  { id: "derivative", label: "Derivatives" },
  { id: "integral", label: "Integrals" },
  { id: "vector", label: "Vectors" },
  { id: "algebra", label: "Algebra & Limits" },
];

export function AdaptivePracticeLab({
  mode,
  customPrompt,
  customExpectedLatex,
  customVerifyMode,
  customPythonCode,
  onPinFormula,
}: AdaptivePracticeLabProps) {
  const [topic, setTopic] = useState<string>("all");
  const [problem, setProblem] = useState<BanditProblemResponse | null>(null);
  const [studentLatex, setStudentLatex] = useState<string>("");
  const [hintLevel, setHintLevel] = useState<number>(1);
  const [verifyRes, setVerifyRes] = useState<MathVerifyResponse | null>(null);
  const [isVerifying, setIsVerifying] = useState<boolean>(false);

  const [pythonCode, setPythonCode] = useState<string>(
    customPythonCode ||
      "# Edit and run Python safely\nnums = [3, 1, 4, 1, 5]\nprint('Sorted:', sorted(nums))"
  );
  const [pythonResult, setPythonResult] = useState<PythonRunResponse | null>(null);
  const [isRunningPy, setIsRunningPy] = useState<boolean>(false);

  useEffect(() => {
    if (customPythonCode) {
      setPythonCode(customPythonCode);
      setPythonResult(null);
    }
  }, [customPythonCode]);

  const loadProblem = (topicOverride?: string) => {
    const activeTopic = topicOverride ?? topic;
    setVerifyRes(null);
    setHintLevel(1);
    fetchNextBanditProblemApi("student-101", activeTopic)
      .then((res) => {
        setProblem(res);
        setStudentLatex("");
      })
      .catch(() => {
        setProblem({
          template_id: "linear_equation_1",
          name: "Linear Equation",
          prompt: "Solve for x: 2x + 3 = 11",
          difficulty: "easy",
          answer_latex: "4",
          verify_mode: "equivalence",
          bkt_mastery: 0.25,
          mastery_summary: { student_id: "student-101", average_mastery: 0.25, templates_tracked: 1 },
        });
      });
  };

  useEffect(() => {
    if (customPrompt && customExpectedLatex) {
      setProblem({
        template_id: "custom_prompt",
        name: "Practice Problem",
        prompt: customPrompt,
        difficulty: "adaptive",
        answer_latex: customExpectedLatex,
        verify_mode: customVerifyMode || "equivalence",
        bkt_mastery: 0.5,
        mastery_summary: { student_id: "student-101", average_mastery: 0.5, templates_tracked: 1 },
      });
      setStudentLatex("");
      setVerifyRes(null);
    } else if (!problem) {
      loadProblem();
    }
  }, [customPrompt, customExpectedLatex, customVerifyMode]);

  const handleVerifyMath = async () => {
    if (!problem || !studentLatex.trim()) return;
    setIsVerifying(true);
    try {
      const res = await verifyMathStepApi({
        student_latex: studentLatex,
        expected_latex: problem.answer_latex,
        mode: problem.verify_mode,
        hint_level: hintLevel,
      });
      setVerifyRes(res);
      if (!res.is_correct && hintLevel < 3) {
        setHintLevel((lvl) => lvl + 1);
      }
      if (problem.template_id !== "custom_prompt") {
        await recordBanditAttemptApi({
          student_id: "student-101",
          template_id: problem.template_id,
          success: res.is_correct,
        });
      }
    } catch {
      setVerifyRes({
        is_correct: false,
        confidence: 0,
        error_type: "offline",
        feedback: "Start the backend server on port 8000 to verify your math step.",
        provenance: "offline",
        help_ladder: null,
      });
    } finally {
      setIsVerifying(false);
    }
  };

  const handleRunPython = async () => {
    setIsRunningPy(true);
    try {
      const res = await runJailedPythonApi(pythonCode);
      setPythonResult(res);
    } catch {
      setPythonResult({
        success: false,
        stdout: "",
        stderr: "Backend offline — start FastAPI server to run Python code.",
        runtime_ms: 0,
        provenance: "offline",
      });
    } finally {
      setIsRunningPy(false);
    }
  };

  const renderedPreview = katex.renderToString(studentLatex || "\\text{Type your answer below...}", {
    throwOnError: false,
  });

  if (mode === "python") {
    return (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          height: "100%",
          minHeight: "540px",
          background: "rgba(18, 18, 22, 0.96)",
          borderRadius: "12px",
          border: "1px solid var(--border)",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            padding: "12px 16px",
            borderBottom: "1px solid var(--border)",
            background: "rgba(10,11,14,0.85)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.9rem", fontWeight: 600 }}>
            <Terminal size={16} color="var(--accent-bright)" /> Python Interactive Runner
          </div>
          <button onClick={handleRunPython} disabled={isRunningPy} className="btn btn-primary" style={{ padding: "6px 14px", fontSize: "0.78rem" }}>
            <Play size={13} /> {isRunningPy ? "Running..." : "Run Code"}
          </button>
        </div>

        <textarea
          value={pythonCode}
          onChange={(e) => setPythonCode(e.target.value)}
          className="font-mono"
          style={{
            flex: 1,
            width: "100%",
            padding: "16px",
            background: "#090a0d",
            border: "none",
            borderBottom: "1px solid var(--border)",
            color: "#f4f4f6",
            fontSize: "0.86rem",
            lineHeight: 1.6,
            resize: "none",
            outline: "none",
          }}
        />

        <div className="terminal" style={{ minHeight: "150px", borderRadius: 0, border: "none" }}>
          <div style={{ fontSize: "0.74rem", color: "var(--fg-muted)", marginBottom: "6px", display: "flex", justifyContent: "space-between" }}>
            <span>OUTPUT</span>
            {pythonResult && <span>{pythonResult.runtime_ms}ms</span>}
          </div>
          {!pythonResult ? (
            <span style={{ color: "var(--fg-dim)" }}>Click Run Code to see output.</span>
          ) : (
            <>
              {pythonResult.stdout && <pre style={{ margin: 0, color: "var(--teal)", whiteSpace: "pre-wrap" }}>{pythonResult.stdout}</pre>}
              {pythonResult.stderr && <pre style={{ margin: 0, color: "var(--danger)", whiteSpace: "pre-wrap" }}>{pythonResult.stderr}</pre>}
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        minHeight: "540px",
        overflowY: "auto",
        background: "rgba(18, 18, 22, 0.96)",
        borderRadius: "12px",
        border: "1px solid var(--border)",
        padding: "20px",
        gap: "16px",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.95rem", fontWeight: 600 }}>
          <Calculator size={17} color="var(--accent-bright)" /> Math Practice
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <select
            value={topic}
            onChange={(e) => {
              const next = e.target.value;
              setTopic(next);
              loadProblem(next);
            }}
            aria-label="Practice topic"
            style={{
              padding: "5px 10px",
              borderRadius: "8px",
              background: "#090a0d",
              border: "1px solid var(--border)",
              color: "var(--fg)",
              fontSize: "0.75rem",
              cursor: "pointer",
            }}
          >
            {TOPIC_OPTIONS.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
          <button onClick={() => loadProblem()} className="btn" style={{ padding: "5px 10px", fontSize: "0.75rem" }}>
            <RefreshCw size={12} /> Next Question
          </button>
        </div>
      </div>

      {/* Current Prompt */}
      <div
        style={{
          padding: "14px 16px",
          borderRadius: "10px",
          background: "rgba(255,255,255,0.03)",
          border: "1px solid var(--border)",
        }}
      >
        <div style={{ fontSize: "0.75rem", color: "var(--accent-bright)", marginBottom: "4px", fontWeight: 600 }}>
          Practice Question
        </div>
        <div style={{ fontSize: "1.08rem", fontWeight: 500, color: "var(--fg)" }}>
          {problem?.prompt || "Solve for x: 2x + 3 = 11"}
        </div>
      </div>

      {/* Live KaTeX Preview Box */}
      <div
        style={{
          padding: "16px",
          borderRadius: "10px",
          background: "#090a0d",
          border: "1px solid rgba(255, 183, 0, 0.25)",
          minHeight: "64px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
        }}
      >
        <span dangerouslySetInnerHTML={{ __html: renderedPreview }} style={{ fontSize: "1.2rem", color: "#fff" }} />
        {onPinFormula && studentLatex && (
          <button onClick={() => onPinFormula(studentLatex)} className="btn" style={{ padding: "5px 10px", fontSize: "0.74rem" }}>
            <Bookmark size={12} /> Pin to Board
          </button>
        )}
      </div>

      {/* Quick Symbol Pad */}
      <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
        {MATH_KEYS.map((k) => (
          <button
            key={k.label}
            type="button"
            onClick={() => setStudentLatex((v) => v + k.insert)}
            className="btn"
            style={{ padding: "5px 10px", fontSize: "0.8rem" }}
          >
            {k.label}
          </button>
        ))}
      </div>

      {/* Answer Input */}
      <div style={{ display: "flex", gap: "8px" }}>
        <input
          value={studentLatex}
          onChange={(e) => setStudentLatex(e.target.value)}
          placeholder="Type math answer (e.g. 4 or 6x + 5)..."
          style={{
            flex: 1,
            padding: "11px 14px",
            background: "#090a0d",
            border: "1px solid var(--border-strong)",
            borderRadius: "8px",
            color: "var(--fg)",
            fontSize: "0.95rem",
          }}
        />
        <button onClick={handleVerifyMath} disabled={isVerifying || !studentLatex.trim()} className="btn btn-primary">
          <Sparkles size={14} /> {isVerifying ? "Checking..." : "Check Answer"}
        </button>
      </div>

      {/* Result + Socratic Hint */}
      {verifyRes && (
        <div
          style={{
            padding: "14px",
            borderRadius: "10px",
            background: verifyRes.is_correct ? "rgba(0, 212, 184, 0.08)" : "rgba(239, 68, 68, 0.08)",
            border: verifyRes.is_correct ? "1px solid var(--teal)" : "1px solid var(--danger)",
            display: "flex",
            flexDirection: "column",
            gap: "8px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 600, color: verifyRes.is_correct ? "var(--teal)" : "var(--danger)" }}>
            {verifyRes.is_correct ? <CheckCircle2 size={17} /> : <XCircle size={17} />}
            {verifyRes.is_correct ? "Correct! Well done." : "Not quite — let's check a hint:"}
          </div>
          <p style={{ fontSize: "0.86rem", color: "var(--fg)" }}>{verifyRes.feedback}</p>
          {verifyRes.help_ladder && (
            <div style={{ padding: "8px 12px", borderRadius: "7px", background: "#0d0f14", borderLeft: "3px solid var(--accent-bright)", fontSize: "0.82rem", color: "var(--fg)" }}>
              <strong style={{ color: "var(--accent-bright)" }}>Hint {verifyRes.help_ladder.level}/3:</strong> {verifyRes.help_ladder.hint}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
