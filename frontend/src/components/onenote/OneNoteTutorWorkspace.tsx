/**
 * OneNoteTutorWorkspace: the Learn board. One handwritten sheet, one tutor, one toolbar row.
 *
 * - Type a question or a problem and the tutor writes it out on the sheet, step by step.
 * - Upload notes or a PDF and the tutor explains them on the same sheet, grounded in the file.
 * - Lecture writes hands-free across parts. The outline on the right jumps to any part.
 * - Demo chips in the tutor panel ask a follow-up at the current writing position.
 * - Save sheet as PDF prints only the board.
 *
 * Layout: a single toolbar row (no hidden options panel). The stage is the board plus a 296px tutor rail,
 * which stacks below the board on narrow screens (see `.learn-stage` in globals.css).
 */

"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ChevronRight, FastForward, FileUp, Maximize2, Minimize2, Pause, PanelRight, Play, PenTool, Printer, Radio, Send, Sparkles, Square, Volume2, VolumeX, Pencil } from "lucide-react";
import { OneNoteBoard } from "@/components/onenote/OneNoteBoard";
import { OneNotePage } from "@/components/onenote/OneNotePageList";
import { STUDIO } from "@/components/onenote/studioTheme";
import { useBoardAgent } from "@/components/onenote/useBoardAgent";
import { PackSummary, ingestMaterialFile, isUploadedPack, listMaterials } from "@/lib/api";
import { ExplainLevel, TeachingStyleInfo, listTeachingStyles } from "@/lib/explainApi";
import { unlockTutorAudio } from "@/lib/speechPlayer";
import { UnderstandingCheck } from "@/components/onenote/UnderstandingCheck";

const TutorCharacter3D = dynamic(
  () => import("@/components/avatar/TutorCharacter3D").then((m) => m.TutorCharacter3D),
  { ssr: false }
);

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/** Demo chips: one click asks a follow-up at the current writing position. */
const STYLE_STORAGE_KEY = "eduai.teachingStyle";
const DEFAULT_TEACHING_STYLE: TeachingStyleInfo = {
  slug: "patient",
  name: "Patient teacher",
  tagline: "Slow and clear, everyday words, one small example",
  voice: "en-US-AndrewNeural",
};

const DEMO_CHIPS = [
  "Explain it another way",
  "Go slower and simpler",
  "Show a worked numeric example",
  "Why did you do the last step?",
];

const LEVEL_OPTIONS: Array<{ value: ExplainLevel; label: string }> = [
  { value: "beginner", label: "Simple" },
  { value: "intermediate", label: "Standard" },
  { value: "advanced", label: "Detailed" },
];

const SPEED_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 1, label: "1×" },
  { value: 1.5, label: "1.5×" },
  { value: 2, label: "2×" },
];

const toolbarStyle: React.CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  gap: "8px",
  padding: "10px 12px",
  marginBottom: "12px",
  background: STUDIO.chrome,
  border: `1px solid ${STUDIO.chromeBorder}`,
  borderRadius: "12px",
};

const questionStyle: React.CSSProperties = {
  flex: "1 1 240px",
  minWidth: "200px",
  background: "#090b12",
  border: `1px solid ${STUDIO.chromeBorder}`,
  borderRadius: "9px",
  padding: "10px 13px",
  color: STUDIO.text,
  fontSize: "0.95rem",
  outline: "none",
};

function primaryButton(enabled: boolean): React.CSSProperties {
  return {
    display: "inline-flex",
    alignItems: "center",
    gap: "6px",
    padding: "10px 14px",
    borderRadius: "9px",
    background: STUDIO.accent,
    border: `1px solid ${STUDIO.accentBright}`,
    color: STUDIO.accentInk,
    fontSize: "0.92rem",
    fontWeight: 700,
    cursor: enabled ? "pointer" : "not-allowed",
    opacity: enabled ? 1 : 0.5,
  };
}

function secondaryButton(disabled: boolean): React.CSSProperties {
  return {
    display: "inline-flex",
    alignItems: "center",
    gap: "6px",
    padding: "9px 12px",
    borderRadius: "9px",
    background: STUDIO.chromeRaised,
    border: `1px solid ${STUDIO.chromeBorder}`,
    color: STUDIO.text,
    fontSize: "0.88rem",
    fontWeight: 600,
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.5 : 1,
  };
}

/** A segmented control: one row of choices, the current one highlighted. */
function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} style={{ display: "inline-flex", borderRadius: "9px", border: `1px solid ${STUDIO.chromeBorder}`, overflow: "hidden" }}>
      {options.map((option) => {
        const pressed = option.value === value;
        return (
          <button
            key={String(option.value)}
            type="button"
            aria-pressed={pressed}
            onClick={() => onChange(option.value)}
            style={{
              padding: "8px 9px",
              background: pressed ? STUDIO.accentSoft : "transparent",
              color: pressed ? STUDIO.accentBright : STUDIO.textMuted,
              border: "none",
              borderRight: `1px solid ${STUDIO.chromeBorder}`,
              fontSize: "0.82rem",
              fontWeight: pressed ? 700 : 500,
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export function OneNoteTutorWorkspace({
  initialPrompt = "",
  initialPackId = "",
  initialLecture = false,
}: {
  initialPrompt?: string;
  initialPackId?: string;
  initialLecture?: boolean;
} = {}) {
  const agent = useBoardAgent();

  const [prompt, setPrompt] = useState(initialPrompt);
  const [activeTopic, setActiveTopic] = useState("");
  const [followUp, setFollowUp] = useState("");
  const [level, setLevel] = useState<ExplainLevel>("beginner");
  const [packs, setPacks] = useState<PackSummary[]>([]);
  const [activePackId, setActivePackId] = useState<string>(initialPackId);
  const [pages, setPages] = useState<OneNotePage[]>([{ title: "Live Notebook" }]);
  const [selectedPage, setSelectedPage] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [showSidebar, setShowSidebar] = useState(true);
  const [showTools, setShowTools] = useState(false); // drawing ribbon: hidden until the student wants it
  const [styles, setStyles] = useState<TeachingStyleInfo[]>([DEFAULT_TEACHING_STYLE]);
  const [styleSlug, setStyleSlug] = useState<string>(DEFAULT_TEACHING_STYLE.slug);
  const currentStyle = styles.find((st) => st.slug === styleSlug) ?? styles[0] ?? DEFAULT_TEACHING_STYLE;
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const immersive = fullscreen || focusMode;
  const autoStartedRef = useRef(false);

  // Keep the state in step with the browser (the student may press Esc to leave full screen).
  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const toggleFullscreen = async () => {
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => setFocusMode(false));
      return;
    }
    if (focusMode) {
      setFocusMode(false);
      return;
    }
    try {
      if (!stageRef.current?.requestFullscreen) throw new Error("unsupported");
      await stageRef.current.requestFullscreen();
    } catch {
      // The browser refused (or has no full-screen mode): fill the window instead.
      setFocusMode(true);
    }
  };

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Load saved study packs on mount. ?q= / ?pack= / ?mode=lecture arrive as props from the learn page.
  useEffect(() => {
    let active = true;
    listMaterials()
      .then((res) => {
        if (active && Array.isArray(res.packs)) setPacks(res.packs);
      })
      .catch(() => {
        // Offline/optional packs fetch failure should not block writing on the board
      });
    return () => {
      active = false;
    };
  }, []);

  // Teaching styles come from the backend; the choice is a per-browser convenience.
  useEffect(() => {
    listTeachingStyles()
      .then((res) => {
        if (Array.isArray(res.styles) && res.styles.length > 0) setStyles(res.styles);
      })
      .catch(() => {
        // Offline: keep the default style.
      });
    try {
      const saved = window.localStorage.getItem(STYLE_STORAGE_KEY);
      if (saved) setStyleSlug(saved);
    } catch {
      // Storage can be blocked (private window); the default style still works.
    }
  }, []);

  useEffect(() => {
    agent.setTeachingStyle(currentStyle.slug, currentStyle.voice);
    try {
      window.localStorage.setItem(STYLE_STORAGE_KEY, currentStyle.slug);
    } catch {
      // Not critical.
    }
    // agent.setTeachingStyle only writes refs, so it is safe to leave out of the dependencies.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStyle.slug, currentStyle.voice]);

  const selectedPackTitle = useMemo(() => {
    if (!activePackId) return "";
    return packs.find((p) => p.pack_id === activePackId)?.title || "";
  }, [activePackId, packs]);

  const uploadedPacks = useMemo(() => packs.filter(isUploadedPack), [packs]);
  // A curated pack with no indexed sections has nothing to teach from, so it is not offered.
  const featuredPacks = useMemo(() => packs.filter((p) => !isUploadedPack(p) && p.total_chunks > 0), [packs]);

  const isBusy = agent.isStreaming || agent.isWriting || agent.lectureActive;
  const canLaunch = prompt.trim().length >= 2 || Boolean(activePackId);

  const startLecture = (topic: string) => {
    setUploadError("");
    setActiveTopic(topic);
    void agent.startContinuousLecture({
      topic,
      pageIndex: selectedPage,
      level,
      activePackId: activePackId || null,
    });
  };

  // Auto-launch once from the URL: ?mode=lecture (or ?lecture=1) starts a lecture, ?q= asks the question.
  // The short delay lets OneNoteBoard register window.eduBoard before the agent starts writing.
  useEffect(() => {
    const clean = initialPrompt.trim();
    if (clean.length < 2 || autoStartedRef.current) return;
    const tid = window.setTimeout(() => {
      if (autoStartedRef.current) return;
      autoStartedRef.current = true;
      setActiveTopic(clean);
      if (initialLecture) {
        startLecture(clean);
      } else {
        void agent.askAgent(clean, {
          pageIndex: selectedPage,
          level,
          activePackId: initialPackId || null,
        });
      }
    }, 120);
    return () => window.clearTimeout(tid);
    // Launch-once on mount by design: the ref guard makes repeat runs no-ops.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPrompt, initialPackId, initialLecture]);

  // Unlock reusable HTMLAudio playback on the first pointer interaction anywhere in the workspace.
  useEffect(() => {
    if (typeof window === "undefined") return;
    window.addEventListener("pointerdown", unlockTutorAudio, { once: true, passive: true });
    return () => window.removeEventListener("pointerdown", unlockTutorAudio);
  }, []);

  const handleWriteAndExplain = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    unlockTutorAudio();
    let text = prompt.trim() || (selectedPackTitle ? `Explain "${selectedPackTitle}" clearly on the board.` : "");
    if (!text) {
      // Nothing typed: if the board already holds notes, ask the tutor to work from them.
      const boardSnap = typeof window !== "undefined" ? window.eduBoard?.run("list_ink") : undefined;
      if (boardSnap?.items?.length) {
        text = "Read the question, equation, or notes currently on this board sheet carefully, restate it aloud, and solve or explain it step by step below.";
      }
    }
    if (!text) return;
    setUploadError("");
    setActiveTopic(text);
    void agent.askAgent(text, {
      pageIndex: selectedPage,
      level,
      activePackId: activePackId || null,
    });
  };

  const handleStartLecture = () => {
    unlockTutorAudio();
    const topic = prompt.trim() || selectedPackTitle;
    if (topic.length < 2) return;
    startLecture(topic);
  };

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > MAX_UPLOAD_BYTES) {
      setUploadError("File exceeds 10 MB limit.");
      return;
    }

    setUploadError("");
    setUploading(true);
    try {
      const ingested = await ingestMaterialFile(file, "uploaded", file.name);
      setPacks((prev) => {
        const filtered = prev.filter((p) => p.pack_id !== ingested.pack_id);
        return [ingested, ...filtered];
      });
      setActivePackId(ingested.pack_id);
      if (!prompt.trim()) setPrompt(file.name);
      setUploading(false);

      const topic = `Complete explanation of uploaded document: ${file.name}`;
      setActiveTopic(file.name);
      void agent.startContinuousLecture({
        topic,
        pageIndex: selectedPage,
        level,
        activePackId: ingested.pack_id,
      });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Could not upload document.");
    } finally {
      setUploading(false);
    }
  };

  const askFollowUp = (question: string) => {
    const q = question.trim();
    if (!q) return;
    unlockTutorAudio();
    void agent.interruptOrAsk(q, {
      pageIndex: selectedPage,
      level,
      activePackId: activePackId || null,
    });
  };

  const handleFollowUp = (e: React.FormEvent) => {
    e.preventDefault();
    const q = followUp.trim();
    if (!q) return;
    setFollowUp("");
    askFollowUp(q);
  };

  const handleAddPage = () => {
    // Compute the new index outside the state updater: updaters must stay pure.
    const nextIndex = pages.length;
    setPages((prev) => [...prev, { title: `Sheet ${prev.length + 1}` }]);
    setSelectedPage(nextIndex);
  };

  // The step counter resets at the start of every run, so this covers both Explain and Lecture.
  const showingPreparing = isBusy && agent.stepsExecutedCount === 0 && activeTopic !== "";

  return (
    <div style={{ padding: "0.35rem 0.6rem 0.6rem", maxWidth: "100%", margin: "0 auto" }}>
      {/* One toolbar row: question, the main actions, then the four quick settings. */}
      <form onSubmit={handleWriteAndExplain} style={toolbarStyle} aria-label="Ask the tutor">
        <input
          id="explain-input"
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="What do you want to learn? e.g. photosynthesis, or solve 2x + 3 = 11"
          aria-label="What do you want to learn"
          style={questionStyle}
        />

        <input
          ref={fileInputRef}
          id="agent-pdf-upload"
          type="file"
          accept=".pdf,.txt,.md,.docx,.pptx"
          onChange={handlePdfUpload}
          style={{ display: "none" }}
        />

        <button type="submit" disabled={!canLaunch || uploading} style={primaryButton(canLaunch && !uploading)}>
          <PenTool size={15} /> Explain
        </button>
        <button type="button" onClick={handleStartLecture} disabled={!canLaunch || uploading} title="A hands-free lecture that writes continuously on the board" style={secondaryButton(!canLaunch || uploading)}>
          <Sparkles size={15} /> Lecture
        </button>

        <span aria-hidden="true" style={{ width: "1px", alignSelf: "stretch", background: STUDIO.chromeBorder, margin: "0 4px" }} />

        <Segmented label="Explain at" value={level} options={LEVEL_OPTIONS} onChange={setLevel} />
        <button
          type="button"
          aria-pressed={agent.voiceEnabled}
          aria-label={agent.voiceEnabled ? "Voice on. Turn off" : "Voice off. Turn on"}
          title={agent.voiceEnabled ? "Voice on" : "Voice off"}
          onClick={() => agent.setVoiceEnabled(!agent.voiceEnabled)}
          style={{ ...secondaryButton(false), padding: "8px 11px", color: agent.voiceEnabled ? STUDIO.teal : STUDIO.textMuted }}
        >
          {agent.voiceEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
        </button>
        <button
          type="button"
          aria-pressed={showSidebar}
          aria-label="Show the tutor panel"
          title="Show or hide the tutor panel"
          onClick={() => setShowSidebar((v) => !v)}
          style={{ ...secondaryButton(false), padding: "8px 11px", color: showSidebar ? STUDIO.accentBright : STUDIO.textMuted }}
        >
          <PanelRight size={16} />
        </button>
        <button
          type="button"
          aria-pressed={showTools}
          aria-label="Show the drawing tools"
          title="Pen, highlighter, shapes and eraser for writing on the board yourself"
          onClick={() => setShowTools((v) => !v)}
          style={{ ...secondaryButton(false), padding: "8px 11px", color: showTools ? STUDIO.accentBright : STUDIO.textMuted }}
        >
          <Pencil size={16} /> Draw
        </button>
      </form>

      {uploadError ? (
        <div
          role="alert"
          style={{
            marginBottom: "8px",
            padding: "8px 12px",
            borderRadius: "8px",
            background: "rgba(185, 28, 28, 0.16)",
            border: "1px solid rgba(248, 113, 113, 0.4)",
            color: "#fecaca",
            fontSize: "0.82rem",
          }}
        >
          {uploadError}
        </div>
      ) : null}

      {/* The stage: the board, and the tutor rail beside it (below it on narrow screens). */}
      <div
        ref={stageRef}
        className="learn-stage"
        style={
          immersive
            ? { position: "fixed", inset: 0, zIndex: 400, background: "#05060a", padding: "12px", overflow: "auto", display: "flex", gap: "12px", alignItems: "stretch" }
            : { position: "relative", display: "flex", gap: "12px", alignItems: "stretch" }
        }
      >
        <div className="board-print-root" style={{ flex: 1, minWidth: 0, position: "relative" }}>
          <OneNoteBoard
            pages={pages}
            selected={selectedPage}
            onSelect={setSelectedPage}
            pagesLabel="Sheets"
            onAddPage={handleAddPage}
            writeSpeed={agent.fastForwardActive ? 20 : agent.playbackSpeed}
            defaultShowPages={false}
            focusSectionY={agent.sectionFocusY}
            showTools={showTools}
          />

          {/* Cold start: the sheet is never blank while the first step is on its way. */}
          {showingPreparing ? (
            <div role="status" aria-live="polite" className="no-print learn-pill learn-pill-preparing" style={{ position: "absolute", bottom: "18px", left: "16px" }}>
              <span className="learn-pulse-dot" aria-hidden="true" />
              Preparing board notes for “{activeTopic.length > 60 ? `${activeTopic.slice(0, 57)}…` : activeTopic}”
            </div>
          ) : null}

          {/* Writing controls float over the sheet, so they never push the board down. */}
          {isBusy ? (
            <div role="status" aria-live="polite" className="no-print learn-pill" style={{ position: "absolute", bottom: "18px", right: "16px" }}>
              <span style={{ color: STUDIO.teal, fontWeight: 600 }}>{agent.isPaused ? "Paused" : "Writing"}</span>
              <button type="button" onClick={agent.togglePause} className="learn-pill-btn">
                {agent.isPaused ? <Play size={13} /> : <Pause size={13} />}
                {agent.isPaused ? "Resume" : "Pause"}
              </button>
              <button type="button" onClick={agent.showAllNow} title="Show the rest of this step now" className="learn-pill-btn">
                <FastForward size={13} /> Skip to end
              </button>
              <button type="button" onClick={agent.stop} className="learn-pill-btn learn-pill-danger">
                <Square size={12} /> Stop
              </button>
            </div>
          ) : null}
        </div>

        {showSidebar ? (
          <aside
            aria-label="AI Tutor Companion"
            className="learn-rail"
            style={{
              width: "296px",
              flexShrink: 0,
              alignSelf: "flex-start",
              display: "flex",
              flexDirection: "column",
              background: STUDIO.chrome,
              border: `1px solid ${STUDIO.chromeBorder}`,
              borderRadius: "10px",
              overflow: "hidden",
            }}
          >
            {/* Teacher tile */}
            <div style={{ height: "200px", position: "relative", borderBottom: `1px solid ${STUDIO.chromeBorder}`, background: "radial-gradient(ellipse at 50% 35%, rgba(245,158,11,0.22), #0d0f18 72%)" }}>
              <TutorCharacter3D mouthEnergyRef={agent.mouthEnergyRef} isSpeaking={agent.isSpeaking || agent.isWriting} isListening={agent.isStreaming} />
              <div style={{ position: "absolute", top: "8px", left: "8px", display: "inline-flex", alignItems: "center", gap: "5px", padding: "3px 9px", borderRadius: "999px", background: "rgba(15, 23, 42, 0.86)", border: `1px solid ${STUDIO.chromeBorder}`, color: STUDIO.text, fontSize: "0.72rem", fontWeight: 600 }}>
                <span style={{ color: STUDIO.accentBright }}>Ashwin</span>
                <span style={{ color: STUDIO.textMuted, fontWeight: 500 }}>· {currentStyle.name}</span>
              </div>
              {agent.lectureActive ? (
                <div style={{ position: "absolute", top: "36px", left: "8px", display: "inline-flex", alignItems: "center", gap: "5px", padding: "3px 8px", borderRadius: "999px", background: "rgba(0, 212, 184, 0.16)", border: `1px solid rgba(0, 212, 184, 0.4)`, color: STUDIO.teal, fontSize: "0.7rem", fontWeight: 600 }}>
                  <Radio size={10} />
                  Part {agent.currentPartNumber} · Live
                </div>
              ) : null}
              <button
                type="button"
                onClick={() => setShowSidebar(false)}
                title="Collapse tutor panel"
                aria-label="Collapse tutor panel"
                style={{ position: "absolute", top: "8px", right: "8px", background: "rgba(15,23,42,0.75)", border: `1px solid ${STUDIO.chromeBorder}`, borderRadius: "6px", color: STUDIO.textMuted, padding: "3px", cursor: "pointer" }}
              >
                <ChevronRight size={14} />
              </button>
            </div>

            {/* Stage controls: full screen and the PDF export */}
            <div className="no-print" style={{ display: "flex", gap: "6px", padding: "8px 9px", borderBottom: `1px solid ${STUDIO.chromeBorder}` }}>
              <button type="button" onClick={toggleFullscreen} aria-pressed={immersive} title={immersive ? "Leave full screen (Esc)" : "Full screen for the board and the tutor"} className="learn-pill-btn" style={{ flex: 1, justifyContent: "center" }}>
                {immersive ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                {immersive ? "Exit full screen" : "Full screen"}
              </button>
              <button type="button" onClick={() => window.print()} title="Print the sheet, or choose Save as PDF" className="learn-pill-btn" style={{ flex: 1, justifyContent: "center" }}>
                <Printer size={14} /> Save as PDF
              </button>
            </div>

            {/* Status / error strip */}
            {agent.statusMessage || agent.errorMessage ? (
              <div
                role={agent.errorMessage ? "alert" : undefined}
                style={{
                  padding: "7px 9px",
                  borderBottom: `1px solid ${STUDIO.chromeBorder}`,
                  fontSize: "0.75rem",
                  lineHeight: 1.35,
                  color: agent.errorMessage ? "#fca5a5" : STUDIO.teal,
                  background: agent.errorMessage ? "rgba(185,28,28,0.15)" : "rgba(0,212,184,0.07)",
                }}
              >
                {agent.errorMessage || agent.statusMessage}
              </div>
            ) : null}

            {/* Outline: jump to any part of the lecture */}
            {agent.lectureSections.length > 0 ? (
              <div className="no-print" style={{ padding: "8px 9px", borderBottom: `1px solid ${STUDIO.chromeBorder}` }}>
                <div style={{ fontSize: "0.7rem", fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: STUDIO.textMuted, marginBottom: "5px" }}>Outline</div>
                <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: "3px" }}>
                  {agent.lectureSections.map((section) => {
                    const canJump = section.startY !== undefined;
                    return (
                      <li key={section.partNumber}>
                        <button
                          type="button"
                          disabled={!canJump}
                          onClick={() => section.startY !== undefined && agent.jumpToSection(section.startY)}
                          title={canJump ? `Jump to Part ${section.partNumber}` : "Not written yet"}
                          className="learn-outline-item"
                          aria-current={section.status === "writing" ? "step" : undefined}
                        >
                          <span style={{ color: section.status === "completed" ? STUDIO.teal : section.status === "writing" ? STUDIO.accentBright : STUDIO.textMuted, fontWeight: 700, minWidth: "46px", textAlign: "left" }}>
                            {section.status === "completed" ? "✓ " : section.status === "writing" ? "● " : "○ "}Part {section.partNumber}
                          </span>
                          {section.title !== `Part ${section.partNumber}` ? (
                            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{section.title}</span>
                          ) : null}
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </div>
            ) : null}

            {/* Teaching style: the same teacher, taught five different ways. */}
            <div className="no-print" style={{ padding: "9px", borderBottom: `1px solid ${STUDIO.chromeBorder}`, display: "grid", gap: "5px" }}>
              <label htmlFor="learn-style-select" style={{ display: "block", fontSize: "0.7rem", fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: STUDIO.textMuted }}>
                Teaching style
              </label>
              <select
                id="learn-style-select"
                value={currentStyle.slug}
                onChange={(e) => setStyleSlug(e.target.value)}
                style={{ width: "100%", background: "#090b12", border: `1px solid ${STUDIO.chromeBorder}`, borderRadius: "8px", padding: "7px 9px", color: STUDIO.text, fontSize: "0.82rem" }}
              >
                {styles.map((st) => (
                  <option key={st.slug} value={st.slug}>
                    {st.name}
                  </option>
                ))}
              </select>
              <span style={{ fontSize: "0.76rem", color: STUDIO.textMuted, lineHeight: 1.35 }}>{currentStyle.tagline}</span>
            </div>

            {/* Notes: upload your own, and pick what the tutor should teach from. */}
            <div className="no-print" style={{ padding: "9px", borderBottom: `1px solid ${STUDIO.chromeBorder}`, display: "grid", gap: "7px" }}>
              <label htmlFor="learn-notes-select" style={{ display: "block", fontSize: "0.7rem", fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: STUDIO.textMuted }}>
                Your notes
              </label>
              {packs.length > 0 ? (
                <select
                  id="learn-notes-select"
                  value={activePackId}
                  onChange={(e) => setActivePackId(e.target.value)}
                  style={{ width: "100%", background: "#090b12", border: `1px solid ${STUDIO.chromeBorder}`, borderRadius: "8px", padding: "7px 9px", color: STUDIO.text, fontSize: "0.82rem" }}
                >
                  <option value="">General knowledge only</option>
                  {uploadedPacks.length > 0 ? (
                    <optgroup label="Your uploaded notes">
                      {uploadedPacks.map((p) => (
                        <option key={p.pack_id} value={p.pack_id}>
                          {p.title}
                        </option>
                      ))}
                    </optgroup>
                  ) : null}
                  {featuredPacks.length > 0 ? (
                    <optgroup label="Featured curated packs">
                      {featuredPacks.map((p) => (
                        <option key={p.pack_id} value={p.pack_id}>
                          {p.title}
                        </option>
                      ))}
                    </optgroup>
                  ) : null}
                </select>
              ) : null}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                title="Upload a PDF or notes and the tutor will teach from them"
                style={{ ...secondaryButton(uploading), justifyContent: "center", width: "100%" }}
              >
                <FileUp size={15} /> {uploading ? "Reading your notes…" : "Upload notes (PDF, text)"}
              </button>
            </div>

            <div className="no-print" style={{ padding: "9px", borderBottom: `1px solid ${STUDIO.chromeBorder}`, display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
              <span style={{ fontSize: "0.7rem", fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: STUDIO.textMuted }}>Writing speed</span>
              <Segmented label="Writing speed" value={agent.playbackSpeed} options={SPEED_OPTIONS} onChange={agent.setPlaybackSpeed} />
            </div>

            <UnderstandingCheck topic={activeTopic || prompt} level={level} enabled={agent.stepsExecutedCount > 0 || activeTopic !== ""} />

            {/* Demo chips: one click asks at the current writing position */}
            <div className="no-print" style={{ padding: "9px", display: "flex", flexWrap: "wrap", gap: "6px", borderBottom: `1px solid ${STUDIO.chromeBorder}` }} aria-label="Quick questions">
              {DEMO_CHIPS.map((chip) => (
                <button key={chip} type="button" onClick={() => askFollowUp(chip)} className="learn-chip">
                  {chip}
                </button>
              ))}
            </div>

            {/* Question box under the chips */}
            <form onSubmit={handleFollowUp} className="no-print" style={{ padding: "9px", display: "flex", flexDirection: "column", gap: "7px", background: "#090b12" }}>
              <textarea
                rows={3}
                value={followUp}
                onChange={(e) => setFollowUp(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    if (followUp.trim()) handleFollowUp(e);
                  }
                }}
                placeholder="Ask Ashwin any doubt or question…"
                aria-label="Ask Ashwin any doubt or question"
                style={{ width: "100%", resize: "vertical", background: "#111625", border: `1px solid ${STUDIO.chromeBorder}`, borderRadius: "7px", padding: "7px 9px", color: STUDIO.text, fontSize: "0.8rem", lineHeight: 1.4, outline: "none" }}
              />
              <button
                type="submit"
                disabled={!followUp.trim()}
                aria-label="Ask Ashwin"
                style={{
                  width: "100%",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "6px",
                  padding: "8px 10px",
                  borderRadius: "7px",
                  background: STUDIO.accent,
                  border: "none",
                  color: STUDIO.accentInk,
                  fontSize: "0.8rem",
                  fontWeight: 700,
                  cursor: followUp.trim() ? "pointer" : "not-allowed",
                  opacity: followUp.trim() ? 1 : 0.5,
                }}
              >
                <Send size={13} />
                Ask Ashwin
              </button>
            </form>
          </aside>
        ) : null}
      </div>
    </div>
  );
}
