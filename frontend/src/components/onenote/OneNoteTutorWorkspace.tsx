/**
 * OneNoteTutorWorkspace: unified 1-board OneNote AI educator used by both `/` and `/explain`.
 *
 * Everything happens on ONE endless handwritten OneNote board:
 * - Type any question/math problem -> streams live strokes, formulas, diagrams & speech down the sheet.
 * - Upload any PDF / notes file -> ingests it and explains step-by-step directly on the same board.
 * - Click `1-Hr Lecture` -> begins writing Part 1 immediately and continues hands-free across
 *   Part 1..10+ down the same endless sheet with background lookahead prefetching.
 * - Minimal collapsible right sidebar with 3D Tutor Avatar, spoken transcript, and live interrupt input.
 */

"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  ChevronRight,
  FastForward,
  FileUp,
  Maximize2,
  Minimize2,
  Pause,
  PenTool,
  Play,
  Radio,
  Send,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
} from "lucide-react";
import { OneNoteBoard } from "@/components/onenote/OneNoteBoard";
import { OneNotePage } from "@/components/onenote/OneNotePageList";
import { useBoardAgent } from "@/components/onenote/useBoardAgent";
import { PackSummary, ingestMaterialFile, listMaterials } from "@/lib/api";
import { ExplainLevel } from "@/lib/explainApi";
import { unlockTutorAudio } from "@/lib/speechPlayer";

const TutorCharacter3D = dynamic(
  () => import("@/components/avatar/TutorCharacter3D").then((m) => m.TutorCharacter3D),
  { ssr: false }
);

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

const topBarStyle: React.CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  gap: "8px",
  padding: "10px 12px",
  marginBottom: "12px",
  background: "rgba(15, 18, 28, 0.94)",
  border: "1px solid rgba(255, 255, 255, 0.1)",
  borderRadius: "12px",
};

const questionStyle: React.CSSProperties = {
  flex: "1 1 320px",
  minWidth: "220px",
  background: "#090b12",
  border: "1px solid rgba(255,255,255,0.16)",
  borderRadius: "9px",
  padding: "10px 13px",
  color: "#f8fafc",
  fontSize: "0.95rem",
  outline: "none",
};

function primaryButton(enabled: boolean): React.CSSProperties {
  return {
    display: "inline-flex",
    alignItems: "center",
    gap: "6px",
    padding: "10px 18px",
    borderRadius: "9px",
    background: "#7719aa",
    border: "1px solid #9333ea",
    color: "#ffffff",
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
    padding: "10px 14px",
    borderRadius: "9px",
    background: "#161b2a",
    border: "1px solid rgba(255,255,255,0.16)",
    color: "#e2e8f0",
    fontSize: "0.88rem",
    fontWeight: 600,
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.5 : 1,
  };
}

const optionsStyle: React.CSSProperties = {
  width: "100%",
  display: "flex",
  flexWrap: "wrap",
  gap: "12px 22px",
  paddingTop: "10px",
  borderTop: "1px solid rgba(255,255,255,0.08)",
};

const writingStripStyle: React.CSSProperties = {
  width: "100%",
  display: "flex",
  alignItems: "center",
  gap: "8px",
  paddingTop: "8px",
  borderTop: "1px solid rgba(255,255,255,0.08)",
};

const stripButton: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: "5px",
  padding: "6px 11px",
  borderRadius: "8px",
  background: "#1e293b",
  border: "1px solid rgba(255,255,255,0.16)",
  color: "#f8fafc",
  fontSize: "0.82rem",
  cursor: "pointer",
};

function OptionRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
      <span style={{ fontSize: "0.74rem", color: "#94a3b8", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em" }}>{label}</span>
      <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>{children}</div>
    </div>
  );
}

function Choice({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      style={{
        padding: "6px 12px",
        borderRadius: "999px",
        background: pressed ? "#ead7f5" : "#161b2a",
        border: pressed ? "1px solid #7719aa" : "1px solid rgba(255,255,255,0.16)",
        color: pressed ? "#4c1d6b" : "#cbd5e1",
        fontSize: "0.83rem",
        fontWeight: pressed ? 700 : 500,
        cursor: "pointer",
      }}
    >
      {children}
    </button>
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
  const [followUp, setFollowUp] = useState("");
  const [level, setLevel] = useState<ExplainLevel>("beginner");
  const [packs, setPacks] = useState<PackSummary[]>([]);
  const [activePackId, setActivePackId] = useState<string>(initialPackId);
  const [pages, setPages] = useState<OneNotePage[]>([{ title: "Live Notebook" }]);
  const [selectedPage, setSelectedPage] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [showSidebar, setShowSidebar] = useState(true);
  const [showOptions, setShowOptions] = useState(false);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const immersive = fullscreen || focusMode;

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
  const autoLaunchedRef = useRef<string>("");

  // Auto-run initial ?q= question (or ?lecture=1 continuous lecture) once OneNoteBoard registers window.eduBoard
  useEffect(() => {
    const clean = initialPrompt.trim();
    const resolvedPack = initialPackId || activePackId || null;
    const launchKey = `${clean}::${resolvedPack ?? ""}::${initialLecture ? "1" : "0"}`;
    if (clean.length < 2 || autoLaunchedRef.current === launchKey) return;
    setPrompt(clean);
    if (initialPackId) setActivePackId(initialPackId);
    const tid = window.setTimeout(() => {
      if (autoLaunchedRef.current === launchKey) return;
      autoLaunchedRef.current = launchKey;
      if (initialLecture) {
        void agent.startContinuousLecture({
          topic: clean,
          pageIndex: selectedPage,
          level,
          activePackId: resolvedPack,
        });
      } else {
        void agent.askAgent(clean, {
          pageIndex: selectedPage,
          level,
          activePackId: resolvedPack,
        });
      }
    }, 120);
    return () => window.clearTimeout(tid);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPrompt, initialPackId, initialLecture]);

  // Unlock reusable HTMLAudio playback on first pointer interaction anywhere in the workspace
  useEffect(() => {
    if (typeof window === "undefined") return;
    window.addEventListener("pointerdown", unlockTutorAudio, { once: true, passive: true });
    return () => window.removeEventListener("pointerdown", unlockTutorAudio);
  }, []);

  // Load saved study packs and honor optional ?q= / ?pack= URL parameters on mount.
  useEffect(() => {
    let active = true;
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const q = sp.get("q");
      const pack = sp.get("pack");
      if (q) setPrompt(q);
      if (pack) setActivePackId(pack);
    }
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

  const selectedPackTitle = useMemo(() => {
    if (!activePackId) return "";
    return packs.find((p) => p.pack_id === activePackId)?.title || "";
  }, [activePackId, packs]);

  const isBusy = agent.isStreaming || agent.isWriting || agent.lectureActive;

  const handleWriteAndExplain = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    unlockTutorAudio();
    let text = prompt.trim() || (selectedPackTitle ? `Explain "${selectedPackTitle}" clearly on the board.` : "");
    if (!text) {
      const boardSnap = typeof window !== "undefined" ? window.eduBoard?.run("list_ink") : undefined;
      if (boardSnap?.items?.length) {
        text = "Read the question, equation, or notes currently on this board sheet carefully, restate it aloud, and solve or explain it step by step below.";
      }
    }
    if (!text) return;
    setUploadError("");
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
    setUploadError("");
    void agent.startContinuousLecture({
      topic,
      pageIndex: selectedPage,
      level,
      activePackId: activePackId || null,
    });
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

      void agent.startContinuousLecture({
        topic: `Complete explanation of uploaded document: ${file.name}`,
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

  const handleFollowUp = (e: React.FormEvent) => {
    e.preventDefault();
    unlockTutorAudio();
    const q = followUp.trim();
    if (!q) return;
    setFollowUp("");
    void agent.interruptOrAsk(q, {
      pageIndex: selectedPage,
      level,
      activePackId: activePackId || null,
    });
  };

  const handleAddPage = () => {
    const nextIndex = pages.length;
    setPages((prev) => [...prev, { title: `Sheet ${prev.length + 1}` }]);
    setSelectedPage(nextIndex);
  };

  const cycleSpeed = () => {
    const next = agent.playbackSpeed >= 2 ? 0.75 : agent.playbackSpeed >= 1.5 ? 2 : agent.playbackSpeed >= 1 ? 1.5 : 1;
    agent.setPlaybackSpeed(next);
  };

  const canLaunch = prompt.trim().length >= 2 || Boolean(activePackId);

  return (
    <div style={{ padding: "0.35rem 0.6rem 0.6rem", maxWidth: "100%", margin: "0 auto" }}>
      {/* Simple top bar: one question box and one main button. Other choices live under Options. */}
      <form onSubmit={handleWriteAndExplain} style={topBarStyle} aria-label="Ask the tutor">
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
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          title="Upload your notes or a PDF, and the tutor will explain it on the board"
          style={secondaryButton(uploading)}
        >
          <FileUp size={15} /> {uploading ? "Reading…" : "Upload notes"}
        </button>
        <button
          type="button"
          onClick={handleStartLecture}
          disabled={!canLaunch || uploading}
          title="A hands-free lecture that writes continuously on the board"
          style={secondaryButton(!canLaunch || uploading)}
        >
          <Sparkles size={15} /> Lecture
        </button>
        <button
          type="button"
          onClick={() => setShowOptions((v) => !v)}
          aria-expanded={showOptions}
          style={secondaryButton(false)}
        >
          <SlidersHorizontal size={15} /> Options
        </button>

        {showOptions ? (
          <div role="group" aria-label="Options" style={optionsStyle}>
            <OptionRow label="Explain at">
              {(["beginner", "intermediate", "advanced"] as const).map((value) => (
                <Choice key={value} pressed={level === value} onClick={() => setLevel(value)}>
                  {{ beginner: "Simple", intermediate: "Standard", advanced: "Detailed" }[value]}
                </Choice>
              ))}
            </OptionRow>
            <OptionRow label="Writing speed">
              {[1, 1.5, 2].map((value) => (
                <Choice key={value} pressed={agent.playbackSpeed === value} onClick={() => agent.setPlaybackSpeed(value)}>
                  {value === 1 ? "Normal" : value === 1.5 ? "Fast" : "Very fast"}
                </Choice>
              ))}
            </OptionRow>
            <OptionRow label="Voice">
              <Choice pressed={agent.voiceEnabled} onClick={() => agent.setVoiceEnabled(true)}>On</Choice>
              <Choice pressed={!agent.voiceEnabled} onClick={() => agent.setVoiceEnabled(false)}>Off</Choice>
            </OptionRow>
            <OptionRow label="Tutor panel">
              <Choice pressed={showSidebar} onClick={() => setShowSidebar(true)}>Show</Choice>
              <Choice pressed={!showSidebar} onClick={() => setShowSidebar(false)}>Hide</Choice>
            </OptionRow>
            {packs.length > 0 ? (
              <OptionRow label="Use my notes">
                <select
                  value={activePackId}
                  onChange={(e) => setActivePackId(e.target.value)}
                  aria-label="Use my notes"
                  style={{ ...questionStyle, flex: "0 1 260px", minWidth: 0, padding: "6px 10px", fontSize: "0.85rem" }}
                >
                  <option value="">Nothing (use general knowledge)</option>
                  {packs.map((p) => (
                    <option key={p.pack_id} value={p.pack_id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </OptionRow>
            ) : null}
          </div>
        ) : null}

        {isBusy ? (
          <div role="status" aria-live="polite" style={writingStripStyle}>
            <span style={{ color: "#5eead4", fontWeight: 600, fontSize: "0.85rem" }}>
              {agent.isPaused ? "Paused" : "The tutor is writing…"}
            </span>
            <span style={{ flex: 1 }} />
            <button type="button" onClick={agent.togglePause} style={stripButton}>
              {agent.isPaused ? <Play size={13} /> : <Pause size={13} />}
              {agent.isPaused ? "Resume" : "Pause"}
            </button>
            <button type="button" onClick={agent.showAllNow} title="Show the rest of this step now" style={stripButton}>
              <FastForward size={13} /> Skip to end
            </button>
            <button type="button" onClick={agent.stop} style={{ ...stripButton, borderColor: "#dc2626", color: "#fecaca" }}>
              <Square size={12} /> Stop
            </button>
          </div>
        ) : null}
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

      {/* Unified Single Board + Collapsible Minimal Tutor Sidebar */}
      <div
        ref={stageRef}
        style={
          immersive
            ? { position: "fixed", inset: 0, zIndex: 400, background: "#05060a", padding: "12px", overflow: "auto", display: "flex", gap: "12px", alignItems: "stretch" }
            : { position: "relative", display: "flex", gap: "12px", alignItems: "stretch" }
        }
      >
        <div style={{ flex: 1, minWidth: 0, position: "relative" }}>
          {!showSidebar ? (
            <button
              type="button"
              onClick={() => setShowSidebar(true)}
              title="Show Ashwin Tutor panel"
              style={{
                position: "absolute",
                right: "14px",
                top: "54px",
                zIndex: 5,
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                padding: "6px 11px",
                borderRadius: "8px",
                background: "rgba(15, 18, 28, 0.92)",
                border: "1px solid rgba(255,255,255,0.18)",
                color: "#5eead4",
                fontSize: "0.78rem",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Show Tutor
            </button>
          ) : null}
          <button
            type="button"
            onClick={toggleFullscreen}
            aria-pressed={immersive}
            title={immersive ? "Leave full screen (Esc)" : "Full screen for the board and the tutor"}
            style={{
              position: "absolute",
              right: "14px",
              bottom: "14px",
              zIndex: 5,
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              padding: "7px 12px",
              borderRadius: "8px",
              background: "rgba(15, 18, 28, 0.92)",
              border: "1px solid rgba(255,255,255,0.18)",
              color: "#e2e8f0",
              fontSize: "0.8rem",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            {immersive ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            {immersive ? "Exit full screen" : "Full screen"}
          </button>
          <OneNoteBoard
            pages={pages}
            selected={selectedPage}
            onSelect={setSelectedPage}
            pagesLabel="Sheets"
            onAddPage={handleAddPage}
            writeSpeed={agent.fastForwardActive ? 20 : agent.playbackSpeed}
            paused={agent.isPaused}
            defaultShowPages={false}
            focusSectionY={agent.sectionFocusY}
          />
        </div>

        {showSidebar ? (
          <aside
            aria-label="AI Tutor Companion"
            style={{
              width: "212px",
              flexShrink: 0,
              alignSelf: "flex-start",
              display: "flex",
              flexDirection: "column",
              background: "rgba(15, 18, 28, 0.94)",
              border: "1px solid rgba(255,255,255,0.1)",
              borderRadius: "8px",
              overflow: "hidden",
            }}
          >
            {/* Compact Zoom-Call / Passport-Photo 3D Avatar Tile */}
            <div style={{ height: "196px", position: "relative", borderBottom: "1px solid rgba(255,255,255,0.08)", background: "radial-gradient(ellipse at 50% 35%, rgba(168,85,247,0.38), #0d0f18 72%)" }}>
              <TutorCharacter3D
                mouthEnergyRef={agent.mouthEnergyRef}
                isSpeaking={agent.isSpeaking}
                isListening={agent.isStreaming}
              />
              <div
                style={{
                  position: "absolute",
                  top: "8px",
                  left: "8px",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "5px",
                  padding: "3px 9px",
                  borderRadius: "999px",
                  background: "rgba(15, 23, 42, 0.86)",
                  border: "1px solid rgba(255,255,255,0.14)",
                  color: "#f8fafc",
                  fontSize: "0.72rem",
                  fontWeight: 600,
                }}
              >
                <span style={{ color: "#5eead4" }}>Ashwin</span>
                <span style={{ color: "#94a3b8", fontWeight: 500 }}>· Teacher</span>
              </div>
              {agent.lectureActive ? (
                <div
                  style={{
                    position: "absolute",
                    bottom: "8px",
                    left: "8px",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "5px",
                    padding: "3px 8px",
                    borderRadius: "999px",
                    background: "rgba(15, 118, 110, 0.9)",
                    color: "#ccfbf1",
                    fontSize: "0.7rem",
                    fontWeight: 600,
                  }}
                >
                  <Radio size={10} />
                  Part {agent.currentPartNumber} · Live
                </div>
              ) : null}
              <button
                type="button"
                onClick={() => setShowSidebar(false)}
                title="Collapse tutor panel"
                style={{
                  position: "absolute",
                  top: "8px",
                  right: "8px",
                  background: "rgba(15,23,42,0.75)",
                  border: "1px solid rgba(255,255,255,0.12)",
                  borderRadius: "6px",
                  color: "#cbd5e1",
                  padding: "3px",
                  cursor: "pointer",
                }}
              >
                <ChevronRight size={14} />
              </button>
            </div>

            {/* Compact Single-Line Status / Error Strip */}
            {(agent.statusMessage || agent.errorMessage) ? (
              <div
                style={{
                  padding: "7px 9px",
                  borderBottom: "1px solid rgba(255,255,255,0.08)",
                  fontSize: "0.73rem",
                  lineHeight: 1.35,
                  color: agent.errorMessage ? "#fca5a5" : "#99f6e4",
                  background: agent.errorMessage ? "rgba(185,28,28,0.15)" : "rgba(0,212,184,0.07)",
                }}
              >
                {agent.errorMessage || agent.statusMessage}
              </div>
            ) : null}

            {/* Clean Question / Doubt Box Right Under Avatar */}
            <form
              onSubmit={handleFollowUp}
              style={{
                padding: "9px",
                display: "flex",
                flexDirection: "column",
                gap: "7px",
                background: "#090b12",
              }}
            >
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
                style={{
                  width: "100%",
                  resize: "vertical",
                  background: "#111625",
                  border: "1px solid rgba(255,255,255,0.12)",
                  borderRadius: "7px",
                  padding: "7px 9px",
                  color: "#f8fafc",
                  fontSize: "0.76rem",
                  lineHeight: 1.4,
                  outline: "none",
                }}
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
                  padding: "7px 10px",
                  borderRadius: "7px",
                  background: "#7719aa",
                  border: "none",
                  color: "#ffffff",
                  fontSize: "0.76rem",
                  fontWeight: 600,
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
