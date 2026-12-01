"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Box,
  Calculator,
  Clock,
  ChevronDown,
  ChevronUp,
  Download,
  FileText,
  Image as ImageIcon,
  Layers,
  MessageSquare,
  PenTool,
  Play,
  Send,
  Sparkles,
  Terminal,
  X,
} from "lucide-react";
import dynamic from "next/dynamic";
import { EduScene3D } from "@/components/3d/EduScene3D";
import type { BoardLessonPayload } from "@/components/board/LiveTeacherBoard";

const LiveTeacherBoard = dynamic(
  () => import("@/components/board/LiveTeacherBoard").then((m) => m.LiveTeacherBoard),
  {
    ssr: false,
    loading: () => (
      <div style={{ height: "100%", minHeight: "560px", display: "flex", alignItems: "center", justifyContent: "center", background: "#1a1a2e", color: "#00d4b8", fontSize: "0.9rem" }}>
        Loading interactive chalkboard…
      </div>
    ),
  }
);
import { AdaptivePracticeLab } from "@/components/labs/AdaptivePracticeLab";
import { VisualAidStage } from "@/components/labs/VisualAidStage";
import { ContinuousLecturePanel } from "@/components/lecture/ContinuousLecturePanel";
import { SafeBoundary } from "@/components/ui/SafeBoundary";
import {
  askTutorApi,
  CourseBeatResponse,
  CoursePlanResponse,
  EducatorPersonaItem,
  fetchPersonasApi,
  fetchSessionRevisionPackApi,
  fetchSuggestionsApi,
  generateEducatorPortraitApi,
  listMaterials,
  MathVerifyMode,
  PackSummary,
  planCourseApi,
  Scene3DSpec,
  TutorAskResponseV2,
  TutorSuggestion,
} from "@/lib/api";

const AMBER = "#ffb700";
const TEAL = "#00d4b8";

type CanvasTab = "chalkboard" | "3d" | "visual" | "math" | "python";

interface ChatTurn {
  id: string;
  question: string;
  reply: TutorAskResponseV2;
}

interface SavedSession {
  id: string;
  title: string;
  updatedAt: number;
  turns: ChatTurn[];
}

const SESSIONS_KEY = "eduai_sessions_v1";

const FALLBACK_SUGGESTIONS: TutorSuggestion[] = [
  { text: "Explain Transformer Self-Attention line by line on the board", subject: "cs" },
  { text: "Visualize Quantum Wave Interference in 3D", subject: "science" },
  { text: "Teach me Distributed Raft Consensus step by step", subject: "cs" },
  { text: "Write a Python Binary Search example I can run", subject: "cs" },
];

const DEFAULT_PERSONAS: EducatorPersonaItem[] = [
  { slug: "intuition_storyteller", display_name: "Intuition Storyteller", tone: "encouraging", learning_style: "visual", voice: "en-US-AriaNeural", tagline: "Stories & visuals" },
  { slug: "step_by_step_proctor", display_name: "Step-by-Step Mentor", tone: "analytical", learning_style: "step_by_step", voice: "en-US-AndrewNeural", tagline: "Line-by-line clarity" },
  { slug: "formal_proof_mathematician", display_name: "Formal Proof Tutor", tone: "analytical", learning_style: "concise", voice: "en-GB-SoniaNeural", tagline: "Rigorous derivations" },
  { slug: "socratic_coach", display_name: "Socratic Coach", tone: "playful", learning_style: "intuition_first", voice: "en-IN-NeerjaNeural", tagline: "Hinglish & hints" },
];

const TABS = [
  { id: "chalkboard", label: "Whiteboard", icon: PenTool },
  { id: "3d", label: "3D View", icon: Box },
  { id: "visual", label: "Diagram", icon: ImageIcon },
  { id: "math", label: "Practice", icon: Calculator },
  { id: "python", label: "Code", icon: Terminal },
] as const;

function timeAgo(ts: number): string {
  const mins = Math.max(1, Math.round((Date.now() - ts) / 60000));
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} hr ago`;
  return `${Math.round(hrs / 24)} d ago`;
}

export default function HomePage() {
  const [promptInput, setPromptInput] = useState<string>("");
  const [personas, setPersonas] = useState<EducatorPersonaItem[]>(DEFAULT_PERSONAS);
  const [styleIndex, setStyleIndex] = useState<number>(0);
  const [packs, setPacks] = useState<PackSummary[]>([]);
  const [selectedPackId, setSelectedPackId] = useState<string>("");
  const [suggestions, setSuggestions] = useState<TutorSuggestion[]>(FALLBACK_SUGGESTIONS);

  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [coursePlan, setCoursePlan] = useState<CoursePlanResponse | null>(null);
  const [sidebarMode, setSidebarMode] = useState<"lecture" | "chat">("chat");
  const [isThinking, setIsThinking] = useState<boolean>(false);
  const [activeCanvas, setActiveCanvas] = useState<CanvasTab>("chalkboard");
  const [pinnedLatex, setPinnedLatex] = useState<string>("");
  const [boardMermaid, setBoardMermaid] = useState<{ id: number; diagram: string } | null>(null);
  const [activeScene3D, setActiveScene3D] = useState<Scene3DSpec | null>(null);
  const [activeImagePrompt, setActiveImagePrompt] = useState<string>("");
  const [activeImageUrl, setActiveImageUrl] = useState<string>("");
  const [activeTitle, setActiveTitle] = useState<string>("Interactive Lesson");
  const [activeCode, setActiveCode] = useState<string>("");
  const [activePracticePrompt, setActivePracticePrompt] = useState<string>("");
  const [activeExpectedLatex, setActiveExpectedLatex] = useState<string>("");
  const [activeVerifyMode, setActiveVerifyMode] = useState<MathVerifyMode>("equivalence");
  const [livePortraitUrl, setLivePortraitUrl] = useState<string>("");
  const [isGeneratingPortrait, setIsGeneratingPortrait] = useState<boolean>(false);
  const [activeBoardLesson, setActiveBoardLesson] = useState<BoardLessonPayload | null>(null);
  const [advanceSignal, setAdvanceSignal] = useState<number>(0);
  const [boardSpokenLine, setBoardSpokenLine] = useState<string>("");
  const [sessions, setSessions] = useState<SavedSession[]>([]);
  const [hudMinimized, setHudMinimized] = useState<boolean>(false);

  const sessionIdRef = useRef<string>("");
  const autoAskedRef = useRef<boolean>(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const latestTurn = turns[turns.length - 1] || null;
  const activePersona = personas[styleIndex] || DEFAULT_PERSONAS[0];

  const applyReplyToCanvas = useCallback((reply: TutorAskResponseV2, questionText = "") => {
    const qLow = questionText.toLowerCase();
    const has3DContent = Boolean(reply.scene_3d_spec || /\b(3d|surface|orbit|helix|dna|gradient descent|loss|sphere|physics|manifold|mesh)\b/.test(qLow));
    const hasCodeContent = Boolean(reply.python_starter_code && /\b(code|python|algorithm|sort|tree|graph|search|dynamic programming|stack|queue)\b/.test(qLow));
    const hasPracticeContent = Boolean(reply.practice_prompt && /\b(practice|quiz|check|verify|test me|exercise|problem)\b/.test(qLow));
    const c = reply.recommended_canvas;
    const pickedCanvas: CanvasTab =
      c === "3d" || (has3DContent && c !== "python")
        ? "3d"
        : c === "python" || hasCodeContent
          ? "python"
          : c === "math" || hasPracticeContent
            ? "math"
            : c === "visual"
              ? "visual"
              : "chalkboard";
    setActiveCanvas(pickedCanvas);
    setPinnedLatex(reply.key_formula_latex || "");
    if (reply.mermaid_diagram) {
      setBoardMermaid({ id: Date.now(), diagram: reply.mermaid_diagram });
    }
    if (reply.scene_3d_spec) setActiveScene3D(reply.scene_3d_spec);
    if (reply.image_prompt) setActiveImagePrompt(reply.image_prompt);
    if (reply.generated_image_url) setActiveImageUrl(reply.generated_image_url);
    if (reply.python_starter_code) setActiveCode(reply.python_starter_code);
    if (reply.practice_prompt) setActivePracticePrompt(reply.practice_prompt);
    if (reply.expected_latex) setActiveExpectedLatex(reply.expected_latex);
    if (reply.verify_mode) setActiveVerifyMode(reply.verify_mode);
    setActiveTitle(reply.answer_title || "Interactive Lesson");

    const lines =
      reply.line_by_line && reply.line_by_line.length > 0
        ? reply.line_by_line
        : (reply.steps || []).map((st, idx) => ({
          line_number: idx + 1,
          content: st,
          what_is_what: reply.explanation,
          spoken_line: st,
          highlight_token: "",
          visual_tag: "step",
        }));

    setActiveBoardLesson({
      lessonId: `chat_${Date.now()}`,
      title: reply.answer_title || questionText || "Interactive Lesson",
      subtitle: "Step-by-Step Teacher Chalkboard",
      overview: reply.explanation,
      keyFormulaLatex: reply.key_formula_latex || "",
      lines,
      mermaidDiagram: reply.mermaid_diagram || "",
      pythonCode: reply.python_starter_code || "",
      checkpointQuestion: reply.practice_prompt || "",
      boardSvg: reply.board_svg || "",
    });
  }, []);

  const launchContinuousLecture = useCallback(
    async (rawTopic: string, opts?: { packId?: string }) => {
      const trimmed = rawTopic.trim();
      if (!trimmed || isThinking) return;
      if (!sessionIdRef.current) sessionIdRef.current = `sess_${Date.now()}`;
      setSidebarMode("lecture");
      setIsThinking(true);
      setPromptInput("");
      const chosen = personas[styleIndex] || DEFAULT_PERSONAS[0];
      try {
        const plan = await planCourseApi({
          topic: trimmed,
          persona_slug: chosen.slug,
          learning_style: chosen.learning_style,
          active_pack_id: (opts?.packId ?? selectedPackId) || null,
        });
        setCoursePlan(plan);
        setActiveTitle(plan.topic);
        setLivePortraitUrl(chosen.portrait_url || "");
        setActiveCanvas("chalkboard");
      } finally {
        setIsThinking(false);
      }
    },
    [isThinking, personas, selectedPackId, styleIndex]
  );

  const handleLectureBeatLoaded = useCallback((beat: CourseBeatResponse) => {
    // Intelligently route canvas: if chapter recommends 3D or practice/code, switch automatically; otherwise chalkboard
    if (beat.recommended_canvas === "3d" && beat.scene_3d_spec) {
      setActiveCanvas("3d");
    } else if (beat.recommended_canvas === "python" && beat.python_code_walkthrough) {
      setActiveCanvas("python");
    } else if (beat.recommended_canvas === "math" && beat.checkpoint_question) {
      setActiveCanvas("math");
    } else {
      setActiveCanvas("chalkboard");
    }
    setPinnedLatex(beat.key_formula_latex || "");
    if (beat.mermaid_diagram) {
      setBoardMermaid({ id: Date.now(), diagram: beat.mermaid_diagram });
    }
    if (beat.scene_3d_spec) setActiveScene3D(beat.scene_3d_spec);
    if (beat.image_prompt) setActiveImagePrompt(beat.image_prompt);
    if (beat.python_code_walkthrough) setActiveCode(beat.python_code_walkthrough);
    if (beat.checkpoint_question) setActivePracticePrompt(beat.checkpoint_question);
    if (beat.expected_answer) setActiveExpectedLatex(beat.expected_answer);
    setActiveTitle(beat.act_title);
    setActiveBoardLesson({
      lessonId: `act_${beat.act_number}_${Date.now()}`,
      title: beat.act_title,
      subtitle: `Chapter ${beat.act_number}`,
      overview: beat.narration_script,
      keyFormulaLatex: beat.key_formula_latex || "",
      lines: beat.line_by_line || [],
      mermaidDiagram: beat.mermaid_diagram || "",
      pythonCode: beat.python_code_walkthrough || "",
      checkpointQuestion: beat.checkpoint_question || "",
      boardSvg: beat.board_svg || "",
    });
  }, []);

  const submitQuestion = useCallback(
    async (rawQuestion: string, opts?: { packId?: string }) => {
      const trimmed = rawQuestion.trim();
      if (!trimmed || isThinking) return;

      if (!sessionIdRef.current) sessionIdRef.current = `sess_${Date.now()}`;
      setSidebarMode("chat");
      setIsThinking(true);
      setPromptInput("");
      const chosenStyle = personas[styleIndex] || DEFAULT_PERSONAS[0];
      const packId = opts?.packId ?? selectedPackId;

      let reply: TutorAskResponseV2;
      try {
        reply = (await askTutorApi({
          question: trimmed,
          persona_slug: chosenStyle.slug,
          learning_style: chosenStyle.learning_style,
          active_pack_id: packId || null,
        })) as TutorAskResponseV2;
      } catch {
        reply = {
          answer_title: trimmed.slice(0, 48),
          explanation:
            "I can't reach the AI server right now (port 8000). Start the backend to get a full personalised explanation — your question is saved.",
          steps: [],
          key_formula_latex: "",
          mermaid_diagram: "",
          recommended_canvas: "chalkboard",
          python_starter_code: "",
          practice_prompt: "",
          expected_latex: "",
          verify_mode: "equivalence",
          citations: [],
        };
      }

      setTurns((prev) => [...prev, { id: `turn_${Date.now()}`, question: trimmed, reply }]);
      applyReplyToCanvas(reply, trimmed);
      setIsThinking(false);
    },
    [applyReplyToCanvas, isThinking, personas, selectedPackId, styleIndex]
  );

  // Mount: load dynamic personas, notes, dynamic suggestions, saved sessions, deep links (?q=, ?pack=, ?lecture=1)
  useEffect(() => {
    fetchPersonasApi()
      .then((res) => {
        if (res.personas?.length) setPersonas(res.personas);
      })
      .catch(() => { });
    listMaterials()
      .then((res) => setPacks(res.packs))
      .catch(() => { });
    fetchSuggestionsApi()
      .then((items) => {
        if (items.length > 0) setSuggestions(items);
      })
      .catch(() => { });

    try {
      const raw = localStorage.getItem(SESSIONS_KEY);
      if (raw) setSessions(JSON.parse(raw) as SavedSession[]);
    } catch {
      // Ignore corrupt storage
    }

    const params = new URLSearchParams(window.location.search);
    const packParam = params.get("pack") || "";
    if (packParam) setSelectedPackId(packParam);
    const q = params.get("q");
    const wantLecture = params.get("lecture") === "1";
    if (q && !autoAskedRef.current) {
      autoAskedRef.current = true;
      setTimeout(() => {
        if (wantLecture) launchContinuousLecture(q, { packId: packParam });
        else submitQuestion(q, { packId: packParam });
      }, 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist the active conversation so students can resume later
  useEffect(() => {
    if (turns.length === 0 || !sessionIdRef.current) return;
    setSessions((prev) => {
      const entry: SavedSession = {
        id: sessionIdRef.current,
        title: turns[0].reply.answer_title || turns[0].question,
        updatedAt: Date.now(),
        turns,
      };
      const next = [entry, ...prev.filter((s) => s.id !== entry.id)].slice(0, 8);
      try {
        localStorage.setItem(SESSIONS_KEY, JSON.stringify(next));
      } catch {
        // Ignore quota errors
      }
      return next;
    });
  }, [turns]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns.length, isThinking]);

  const resumeSession = (s: SavedSession) => {
    sessionIdRef.current = s.id;
    setTurns(s.turns);
    const last = s.turns[s.turns.length - 1];
    if (last) applyReplyToCanvas(last.reply, last.question);
  };

  const deleteSession = (id: string) => {
    setSessions((prev) => {
      const next = prev.filter((s) => s.id !== id);
      try {
        localStorage.setItem(SESSIONS_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
  };

  const startNewTopic = () => {
    sessionIdRef.current = "";
    setTurns([]);
    setCoursePlan(null);
    setActiveBoardLesson(null);
    setBoardSpokenLine("");
    setPinnedLatex("");
    setBoardMermaid(null);
    setActiveScene3D(null);
    setActiveImagePrompt("");
    setActiveImageUrl("");
    setActiveCanvas("chalkboard");
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submitQuestion(promptInput);
    }
  };

  // =========================================================================
  // LANDING: prompt-first, nothing loads until the student asks
  // =========================================================================
  if (turns.length === 0 && !coursePlan) {
    return (
      <div className="container" style={{ paddingTop: "4rem", paddingBottom: "5rem" }}>
        <div style={{ maxWidth: "780px", margin: "0 auto", textAlign: "center" }}>
          <div
            className="reveal reveal-1 float-gentle"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "8px",
              padding: "6px 16px",
              borderRadius: "999px",
              background: "rgba(255, 183, 0, 0.1)",
              border: "1px solid rgba(255, 183, 0, 0.25)",
              color: AMBER,
              fontSize: "0.82rem",
              fontWeight: 500,
              marginBottom: "1.5rem",
            }}
          >
            <Sparkles size={14} color={AMBER} /> Your AI visual tutor
          </div>

          <h1
            className="font-serif reveal reveal-2"
            style={{
              fontSize: "clamp(2.6rem, 5.5vw, 4.1rem)",
              fontWeight: 400,
              lineHeight: 1.08,
              letterSpacing: "-0.025em",
              marginBottom: "1.1rem",
            }}
          >
            Ask anything. <span className="accent">See it click.</span>
          </h1>

          <p
            className="reveal reveal-2"
            style={{ color: "var(--fg-muted)", fontSize: "1.06rem", lineHeight: 1.6, maxWidth: "540px", margin: "0 auto 2rem" }}
          >
            Type any question or attach class notes. EduAI breaks it down step by step on a whiteboard, 3D model, practice pad, or code lab.
          </p>

          {/* Clean Single-Box Composer */}
          <div
            className="card prompt-shell reveal reveal-3"
            style={{ padding: "1.2rem 1.35rem", textAlign: "left", borderRadius: "20px", background: "rgba(15, 17, 24, 0.94)" }}
          >
            <textarea
              value={promptInput}
              onChange={(e) => setPromptInput(e.target.value)}
              onKeyDown={handleKeyDown}
              rows={3}
              placeholder="What do you want to understand today?"
              style={{
                width: "100%",
                background: "transparent",
                border: "none",
                outline: "none",
                color: "var(--fg)",
                fontSize: "1.05rem",
                lineHeight: 1.6,
                resize: "none",
                fontFamily: "var(--font-sans)",
              }}
            />

            <div
              className="composer-row"
              style={{ borderTop: "1px solid var(--border)", paddingTop: "0.85rem", marginTop: "0.35rem", flexWrap: "wrap" }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0, flexWrap: "wrap" }}>
                <select
                  value={String(styleIndex)}
                  onChange={(e) => setStyleIndex(Number(e.target.value))}
                  aria-label="Teaching style"
                  title="Choose how your tutor explains concepts"
                  style={{
                    padding: "6px 11px",
                    borderRadius: "999px",
                    background: "rgba(255, 183, 0, 0.09)",
                    border: "1px solid rgba(255, 183, 0, 0.3)",
                    color: AMBER,
                    fontSize: "0.78rem",
                    fontWeight: 500,
                    cursor: "pointer",
                  }}
                >
                  {personas.map((s, idx) => (
                    <option key={s.slug} value={String(idx)} style={{ background: "#0e1017", color: "#f8fafc" }}>
                      Style: {s.display_name}
                    </option>
                  ))}
                </select>

                {packs.length > 0 && (
                  <select
                    value={selectedPackId}
                    onChange={(e) => setSelectedPackId(e.target.value)}
                    aria-label="Attach study notes"
                    style={{
                      maxWidth: "185px",
                      padding: "6px 10px",
                      borderRadius: "999px",
                      background: "rgba(0, 212, 184, 0.09)",
                      border: "1px solid rgba(0, 212, 184, 0.28)",
                      color: TEAL,
                      fontSize: "0.78rem",
                      cursor: "pointer",
                    }}
                  >
                    <option value="" style={{ background: "#0e1017", color: "#f8fafc" }}>Notes: None</option>
                    {packs.map((p) => (
                      <option key={p.pack_id} value={p.pack_id} style={{ background: "#0e1017", color: "#f8fafc" }}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                )}

                <Link
                  href="/materials"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "5px",
                    fontSize: "0.78rem",
                    color: "var(--fg-muted)",
                    textDecoration: "none",
                    whiteSpace: "nowrap",
                    padding: "5px 8px",
                    borderRadius: "999px",
                  }}
                >
                  <FileText size={13} /> + Notes
                </Link>
              </div>

              <div style={{ display: "flex", gap: "8px", alignItems: "center", flexShrink: 0, flexWrap: "wrap" }}>
                <button
                  onClick={() => launchContinuousLecture(promptInput)}
                  disabled={!promptInput.trim() || isThinking}
                  className="btn"
                  style={{
                    padding: "9px 15px",
                    fontSize: "0.84rem",
                    borderRadius: "999px",
                    borderColor: "rgba(0, 212, 184, 0.35)",
                    color: TEAL,
                  }}
                >
                  <Play size={13} /> Full Lesson
                </button>
                <button
                  onClick={() => submitQuestion(promptInput)}
                  disabled={!promptInput.trim() || isThinking}
                  className="btn btn-primary"
                  style={{ padding: "9px 20px", fontSize: "0.88rem", borderRadius: "999px" }}
                >
                  {isThinking ? "Preparing…" : "Ask EduAI"}
                  <ArrowRight size={15} />
                </button>
              </div>
            </div>
          </div>

          {isThinking && (
            <div className="thinking-shimmer" style={{ marginTop: "1.1rem", padding: "0.9rem 1rem", borderRadius: "14px", color: AMBER, fontSize: "0.88rem" }}>
              Preparing your explanation and workspace…
            </div>
          )}

          {/* Topic starters */}
          <div className="reveal reveal-4" style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "8px", marginTop: "1.4rem" }}>
            {suggestions.slice(0, 4).map((s) => (
              <button
                key={s.text}
                onClick={() => submitQuestion(s.text, { packId: s.pack_id })}
                className="btn"
                style={{ padding: "7px 14px", borderRadius: "999px", fontSize: "0.8rem", background: "rgba(255,255,255,0.025)" }}
              >
                {s.text}
              </button>
            ))}
          </div>
        </div>

        {/* Resume previous lessons */}
        {sessions.length > 0 && (
          <section className="reveal reveal-4" style={{ maxWidth: "740px", margin: "3rem auto 0" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "0.8rem", color: "var(--fg-muted)", fontSize: "0.84rem", fontWeight: 600 }}>
              <Clock size={14} /> Continue learning
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              {sessions.slice(0, 3).map((s) => (
                <div key={s.id} style={{ display: "flex", gap: "8px", alignItems: "stretch" }}>
                  <button className="session-card" onClick={() => resumeSession(s)}>
                    <span style={{ minWidth: 0 }}>
                      <span style={{ display: "block", fontSize: "0.95rem", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {s.title}
                      </span>
                      <span style={{ fontSize: "0.78rem", color: "var(--fg-muted)" }}>
                        {s.turns.length} question{s.turns.length === 1 ? "" : "s"} · {timeAgo(s.updatedAt)}
                      </span>
                    </span>
                    <ArrowRight size={16} color={AMBER} />
                  </button>
                  <button
                    onClick={() => deleteSession(s.id)}
                    aria-label={`Delete ${s.title}`}
                    className="btn"
                    style={{ padding: "0 12px", borderRadius: "12px" }}
                  >
                    <X size={14} />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  // =========================================================================
  // WORKSPACE: full-board canvas stage with floating collapsible teacher HUD
  // =========================================================================
  const showHUD = Boolean(coursePlan || turns.length > 0 || sidebarMode === "lecture");

  return (
    <div className="workspace-shell">
      {/* ---------- Canvas stage (DOMINATES THE FULL SCREEN) ---------- */}
      <section className="workspace-stage">
        <div className="workspace-stage-bar">
          <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
            <button
              onClick={startNewTopic}
              className="btn"
              style={{ padding: "5px 12px", fontSize: "0.78rem", borderRadius: "999px" }}
              title="Start a new topic"
            >
              <ArrowLeft size={13} /> New Topic
            </button>
            <h2 className="font-serif" style={{ fontSize: "1.25rem", fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", minWidth: 0, margin: 0 }}>
              {activeTitle || latestTurn?.reply.answer_title || "Interactive Chalkboard"}
            </h2>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0, flexWrap: "wrap" }}>
            {/* Live Lecture Quick-Trigger */}
            {!coursePlan && (
              <button
                onClick={() => launchContinuousLecture(activeTitle || latestTurn?.question || "Interactive Lesson")}
                disabled={isThinking}
                className="btn"
                style={{
                  padding: "5px 12px",
                  fontSize: "0.78rem",
                  borderRadius: "999px",
                  borderColor: "rgba(0, 212, 184, 0.4)",
                  color: TEAL,
                  background: "rgba(0, 212, 184, 0.08)",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "5px",
                }}
              >
                <Play size={12} /> {isThinking ? "Preparing…" : "Live Lecture"}
              </button>
            )}

            {/* Teacher HUD Toggle Pill */}
            {showHUD && (
              <button
                onClick={() => setHudMinimized((prev) => !prev)}
                className="btn"
                style={{
                  padding: "5px 12px",
                  fontSize: "0.78rem",
                  borderRadius: "999px",
                  background: hudMinimized ? "rgba(255, 183, 0, 0.12)" : "rgba(255, 255, 255, 0.06)",
                  borderColor: hudMinimized ? "rgba(255, 183, 0, 0.4)" : "var(--border)",
                  color: hudMinimized ? AMBER : "var(--fg)",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "5px",
                }}
              >
                <Sparkles size={12} />
                {hudMinimized ? "Show Teacher" : "Hide Teacher"}
                {hudMinimized ? <ChevronDown size={12} /> : <ChevronUp size={12} />}
              </button>
            )}

            <button
              onClick={async () => {
                const sid = sessionIdRef.current || "live";
                try {
                  const pack = await fetchSessionRevisionPackApi(sid);
                  const blob = new Blob([JSON.stringify(pack, null, 2)], { type: "application/json" });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `revision_pack_${sid}.json`;
                  a.click();
                  URL.revokeObjectURL(url);
                } catch {
                  const fallback = {
                    session_id: sid,
                    generated_at: new Date().toISOString(),
                    topic: activeTitle || "Active Lesson",
                    persona: activePersona.display_name,
                    notes: latestTurn?.reply.explanation || "No notes recorded yet",
                  };
                  const blob = new Blob([JSON.stringify(fallback, null, 2)], { type: "application/json" });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `revision_pack_${sid}.json`;
                  a.click();
                  URL.revokeObjectURL(url);
                }
              }}
              title="Download Session Revision Pack (board notes, formulas & mastery)"
              className="btn"
              style={{
                padding: "6px 11px",
                fontSize: "0.78rem",
                borderRadius: "8px",
                background: "rgba(0, 212, 184, 0.09)",
                border: "1px solid rgba(0, 212, 184, 0.3)",
                color: TEAL,
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
              }}
            >
              <Download size={13} /> Revision Pack
            </button>

            <div style={{ display: "flex", gap: "4px", background: "rgba(255,255,255,0.03)", padding: "4px", borderRadius: "12px", border: "1px solid var(--border)", flexWrap: "wrap" }}>
              {TABS.map((tab) => {
                const Icon = tab.icon;
                const active = activeCanvas === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveCanvas(tab.id)}
                    className={active ? "btn btn-primary" : "btn"}
                    style={{
                      padding: "6px 12px",
                      fontSize: "0.8rem",
                      borderRadius: "8px",
                      border: active ? undefined : "1px solid transparent",
                      background: active ? undefined : "transparent",
                    }}
                  >
                    <Icon size={14} /> {tab.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="workspace-stage-body">
          <SafeBoundary fallbackTitle="Visual Tool Paused">
            {activeCanvas === "chalkboard" && (
              <LiveTeacherBoard
                sessionId={sessionIdRef.current || "live"}
                lesson={activeBoardLesson}
                personaSlug={activePersona.slug}
                personaName={activePersona.display_name}
                personaVoice={activePersona.voice}
                activePackId={selectedPackId}
                pinnedLatex={pinnedLatex}
                externalMermaid={boardMermaid}
                height="100%"
                onActiveSpokenText={(txt) => setBoardSpokenLine(txt)}
                onLessonFinished={() => {
                  if (activePracticePrompt || latestTurn?.reply.practice_prompt) {
                    setActiveCanvas("math");
                  } else if (activeCode || latestTurn?.reply.python_starter_code) {
                    setActiveCanvas("python");
                  } else if (sidebarMode === "lecture") {
                    setAdvanceSignal((n) => n + 1);
                  }
                }}
                onOpenSketchQuery={({ question }) => submitQuestion(question)}
              />
            )}

            {activeCanvas === "3d" && <EduScene3D sceneSpec={activeScene3D} initialSurface="elliptical" initialLr={0.25} />}

            {activeCanvas === "visual" && (
              <VisualAidStage
                topic={activeTitle || latestTurn?.question || "Concept Overview"}
                initialPrompt={activeImagePrompt}
                initialImageUrl={activeImageUrl}
              />
            )}

            {(activeCanvas === "math" || activeCanvas === "python") && (
              <AdaptivePracticeLab
                mode={activeCanvas}
                customPrompt={activePracticePrompt || latestTurn?.reply.practice_prompt}
                customExpectedLatex={activeExpectedLatex || latestTurn?.reply.expected_latex}
                customVerifyMode={activeVerifyMode || latestTurn?.reply.verify_mode}
                customPythonCode={activeCode || latestTurn?.reply.python_starter_code}
                onPinFormula={(latex) => {
                  setPinnedLatex(latex);
                  setActiveCanvas("chalkboard");
                }}
              />
            )}
          </SafeBoundary>
        </div>
      </section>

      {/* ---------- Floating Teacher / Lecture HUD (Never blocks whiteboard) ---------- */}
      {showHUD && (
        <aside className={`teacher-floating-hud ${hudMinimized ? "minimized" : ""}`}>
          {/* Minimized Pill */}
          {hudMinimized ? (
            <div
              onClick={() => setHudMinimized(false)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "10px",
                padding: "8px 16px",
                cursor: "pointer",
                userSelect: "none",
              }}
            >
              <div
                style={{
                  width: "10px",
                  height: "10px",
                  borderRadius: "50%",
                  background: TEAL,
                  boxShadow: "0 0 10px #00d4b8",
                }}
              />
              <span style={{ fontSize: "0.82rem", fontWeight: 600, color: "#fff" }}>
                {activePersona.display_name}
              </span>
              <span style={{ fontSize: "0.74rem", color: "var(--fg-muted)" }}>
                {coursePlan ? "Lecture Active" : "Ask Question"}
              </span>
              <ChevronDown size={14} color={AMBER} />
            </div>
          ) : (
            <>
              {/* HUD Header with Mode Switcher & Minimize Button */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "10px",
                  padding: "10px 14px",
                  borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
                  background: "rgba(10, 12, 18, 0.95)",
                }}
              >
                <div
                  style={{
                    display: "inline-flex",
                    background: "rgba(255, 255, 255, 0.05)",
                    padding: "2px",
                    borderRadius: "999px",
                    border: "1px solid var(--border)",
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setSidebarMode("chat")}
                    style={{
                      padding: "4px 12px",
                      borderRadius: "999px",
                      fontSize: "0.74rem",
                      fontWeight: sidebarMode === "chat" ? 600 : 400,
                      background: sidebarMode === "chat" ? "rgba(255, 183, 0, 0.16)" : "transparent",
                      color: sidebarMode === "chat" ? AMBER : "var(--fg-muted)",
                      border: sidebarMode === "chat" ? "1px solid rgba(255, 183, 0, 0.4)" : "1px solid transparent",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: "4px",
                    }}
                  >
                    <MessageSquare size={11} /> Chat
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setSidebarMode("lecture");
                      if (!coursePlan) {
                        const topic = latestTurn?.question || activeTitle || "Interactive Lesson";
                        await launchContinuousLecture(topic);
                      }
                    }}
                    style={{
                      padding: "4px 12px",
                      borderRadius: "999px",
                      fontSize: "0.74rem",
                      fontWeight: sidebarMode === "lecture" ? 600 : 400,
                      background: sidebarMode === "lecture" ? "rgba(0, 212, 184, 0.16)" : "transparent",
                      color: sidebarMode === "lecture" ? TEAL : "var(--fg-muted)",
                      border: sidebarMode === "lecture" ? "1px solid rgba(0, 212, 184, 0.4)" : "1px solid transparent",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: "4px",
                    }}
                  >
                    <Play size={11} /> Lecture
                  </button>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                  <button
                    onClick={() => setHudMinimized(true)}
                    className="btn"
                    style={{ padding: "4px 8px", fontSize: "0.72rem", borderRadius: "999px" }}
                    title="Minimize HUD"
                  >
                    <ChevronUp size={13} />
                  </button>
                </div>
              </div>

              {/* HUD Content */}
              {sidebarMode === "lecture" ? (
                coursePlan ? (
                  <ContinuousLecturePanel
                    plan={coursePlan}
                    personaName={activePersona.display_name}
                    personaVoice={activePersona.voice}
                    personaPortraitUrl={livePortraitUrl || activePersona.portrait_url}
                    learningStyle={activePersona.learning_style}
                    activePackId={selectedPackId}
                    advanceSignal={advanceSignal}
                    liveSpokenLine={boardSpokenLine}
                    onBeatLoaded={handleLectureBeatLoaded}
                    isGeneratingPortrait={isGeneratingPortrait}
                    onGeneratePortrait={async () => {
                      setIsGeneratingPortrait(true);
                      try {
                        const res = await generateEducatorPortraitApi(activePersona.slug, coursePlan.topic, true);
                        if (res.portrait_url) setLivePortraitUrl(res.portrait_url);
                      } finally {
                        setIsGeneratingPortrait(false);
                      }
                    }}
                    onExitLecture={() => setSidebarMode("chat")}
                  />
                ) : (
                  <div style={{ flex: 1, padding: "1.5rem 1.25rem", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", textAlign: "center", gap: "0.9rem" }}>
                    <Layers size={30} color={TEAL} />
                    <h3 className="font-serif" style={{ fontSize: "1.15rem", margin: 0 }}>Guided Live Lesson</h3>
                    <p style={{ fontSize: "0.82rem", color: "var(--fg-muted)", maxWidth: "260px", lineHeight: 1.5, margin: 0 }}>
                      AI breaks this topic down on the full whiteboard with speech and live equations.
                    </p>
                    <button
                      onClick={() => launchContinuousLecture(latestTurn?.question || activeTitle)}
                      disabled={isThinking}
                      className="btn btn-teal"
                      style={{ borderRadius: "999px", padding: "8px 18px", fontSize: "0.82rem" }}
                    >
                      <Play size={13} /> {isThinking ? "Preparing Lesson…" : "Start Full Lesson"}
                    </button>
                  </div>
                )
              ) : (
                <>
                  <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "14px", display: "flex", flexDirection: "column", gap: "14px" }}>
                    {turns.map((turn) => (
                      <div key={turn.id} style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                        <div
                          style={{
                            alignSelf: "flex-end",
                            maxWidth: "88%",
                            padding: "8px 12px",
                            borderRadius: "14px 14px 3px 14px",
                            background: "var(--accent-soft)",
                            border: "1px solid rgba(255, 183, 0, 0.28)",
                            fontSize: "0.86rem",
                          }}
                        >
                          {turn.question}
                        </div>

                        <div style={{ padding: "12px", borderRadius: "10px", background: "rgba(255,255,255,0.03)", border: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: "6px" }}>
                          <div style={{ fontSize: "0.9rem", fontWeight: 600 }}>{turn.reply.answer_title}</div>
                          <p style={{ fontSize: "0.82rem", color: "var(--fg-muted)", lineHeight: 1.55, margin: 0 }}>{turn.reply.explanation}</p>

                          {turn.reply.citations.length > 0 && (
                            <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", paddingTop: "2px" }}>
                              {turn.reply.citations.map((c) => (
                                <span key={c.chunk_id} className="badge badge-teal" style={{ fontSize: "0.7rem", padding: "2px 6px" }}>
                                  <BookOpen size={10} /> Page {c.page}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}

                    {isThinking && (
                      <div className="thinking-shimmer" style={{ padding: "10px 12px", borderRadius: "10px", fontSize: "0.82rem", color: AMBER }}>
                        Writing explanation on board…
                      </div>
                    )}
                    <div ref={chatEndRef} />
                  </div>

                  <div style={{ padding: "10px 12px 12px", borderTop: "1px solid rgba(255,255,255,0.08)" }}>
                    <div style={{ display: "flex", gap: "8px", alignItems: "flex-end" }}>
                      <textarea
                        value={promptInput}
                        onChange={(e) => setPromptInput(e.target.value)}
                        onKeyDown={handleKeyDown}
                        rows={2}
                        placeholder="Ask a follow-up or doubt…"
                        style={{
                          flex: 1,
                          padding: "8px 10px",
                          borderRadius: "10px",
                          background: "#090a0e",
                          border: "1px solid var(--border-strong)",
                          color: "var(--fg)",
                          fontSize: "0.84rem",
                          resize: "none",
                          outline: "none",
                          fontFamily: "var(--font-sans)",
                        }}
                      />
                      <button
                        onClick={() => submitQuestion(promptInput)}
                        disabled={!promptInput.trim() || isThinking}
                        aria-label="Send"
                        className="btn btn-primary"
                        style={{ padding: "8px 12px", borderRadius: "10px", flexShrink: 0 }}
                      >
                        <Send size={15} />
                      </button>
                    </div>
                  </div>
                </>
              )}
            </>
          )}
        </aside>
      )}
    </div>
  );
}
