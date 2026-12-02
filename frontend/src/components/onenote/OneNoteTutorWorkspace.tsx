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
  Pause,
  PenTool,
  Play,
  Radio,
  Send,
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

const TutorCharacter3D = dynamic(
  () => import("@/components/avatar/TutorCharacter3D").then((m) => m.TutorCharacter3D),
  { ssr: false }
);

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export function OneNoteTutorWorkspace() {
  const agent = useBoardAgent();

  const [prompt, setPrompt] = useState("");
  const [followUp, setFollowUp] = useState("");
  const [level, setLevel] = useState<ExplainLevel>("beginner");
  const [packs, setPacks] = useState<PackSummary[]>([]);
  const [activePackId, setActivePackId] = useState<string>("");
  const [pages, setPages] = useState<OneNotePage[]>([{ title: "Live Notebook" }]);
  const [selectedPage, setSelectedPage] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [showSidebar, setShowSidebar] = useState(true);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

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
    const text = prompt.trim() || (selectedPackTitle ? `Explain "${selectedPackTitle}" clearly on the board.` : "");
    if (!text) return;
    setUploadError("");
    void agent.askAgent(text, {
      pageIndex: selectedPage,
      level,
      activePackId: activePackId || null,
    });
  };

  const handleStartLecture = () => {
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
    setPages((prev) => {
      const nextNum = prev.length + 1;
      const next = [...prev, { title: `Sheet ${nextNum}` }];
      setSelectedPage(next.length - 1);
      return next;
    });
  };

  const cycleSpeed = () => {
    const next = agent.playbackSpeed >= 2 ? 1 : agent.playbackSpeed >= 1.5 ? 2 : 1.5;
    agent.setPlaybackSpeed(next);
  };

  const canLaunch = prompt.trim().length >= 2 || Boolean(activePackId);

  return (
    <div style={{ padding: "0.35rem 0.6rem 0.6rem", maxWidth: "100%", margin: "0 auto" }}>
      {/* Clean Top Control Bar — Zero hardcoding, Zero mode tabs */}
      <form
        onSubmit={handleWriteAndExplain}
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: "8px",
          padding: "8px 12px",
          marginBottom: "10px",
          background: "rgba(15, 18, 28, 0.9)",
          border: "1px solid rgba(255, 255, 255, 0.1)",
          borderRadius: "10px",
        }}
      >
        <input
          id="explain-input"
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Ask any math problem, topic, or question to write live on the OneNote board…"
          aria-label="Topic or question for the AI whiteboard tutor"
          style={{
            flex: "1 1 300px",
            minWidth: "220px",
            background: "#090b12",
            border: "1px solid rgba(255,255,255,0.14)",
            borderRadius: "8px",
            padding: "8px 12px",
            color: "#f8fafc",
            fontSize: "0.9rem",
            outline: "none",
          }}
        />

        <input
          ref={fileInputRef}
          id="agent-pdf-upload"
          type="file"
          accept=".pdf,.txt,.md,.docx,.pptx"
          onChange={handlePdfUpload}
          style={{ display: "none" }}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          title="Upload PDF or notes file to explain step-by-step on this board"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            padding: "8px 11px",
            borderRadius: "8px",
            background: "#161b2a",
            border: "1px solid rgba(255,255,255,0.14)",
            color: "#e2e8f0",
            fontSize: "0.82rem",
            fontWeight: 500,
            cursor: uploading ? "wait" : "pointer",
          }}
        >
          <FileUp size={14} />
          {uploading ? "Reading PDF…" : "Upload PDF"}
        </button>

        <select
          value={level}
          onChange={(e) => setLevel(e.target.value as ExplainLevel)}
          aria-label="Explanation depth"
          style={{
            background: "#090b12",
            border: "1px solid rgba(255,255,255,0.14)",
            borderRadius: "8px",
            padding: "8px 10px",
            color: "#e2e8f0",
            fontSize: "0.82rem",
          }}
        >
          <option value="beginner">Intuitive</option>
          <option value="intermediate">Standard</option>
          <option value="advanced">Rigorous</option>
        </select>

        {packs.length > 0 ? (
          <select
            value={activePackId}
            onChange={(e) => setActivePackId(e.target.value)}
            aria-label="Attached document"
            style={{
              maxWidth: "180px",
              background: "#090b12",
              border: "1px solid rgba(255,255,255,0.14)",
              borderRadius: "8px",
              padding: "8px 10px",
              color: activePackId ? "#5eead4" : "#94a3b8",
              fontSize: "0.82rem",
            }}
          >
            <option value="">No attached PDF</option>
            {packs.map((p) => (
              <option key={p.pack_id} value={p.pack_id}>
                {p.title}
              </option>
            ))}
          </select>
        ) : null}

        <button
          type="submit"
          disabled={!canLaunch || uploading}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            padding: "8px 14px",
            borderRadius: "8px",
            background: "#7719aa",
            border: "1px solid #9333ea",
            color: "#ffffff",
            fontSize: "0.84rem",
            fontWeight: 600,
            cursor: canLaunch ? "pointer" : "not-allowed",
            opacity: canLaunch ? 1 : 0.5,
          }}
        >
          <PenTool size={14} />
          Write &amp; Explain
        </button>

        <button
          type="button"
          onClick={handleStartLecture}
          disabled={!canLaunch || uploading}
          title="Start a continuous hands-free lecture writing naturally down this OneNote sheet"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            padding: "8px 13px",
            borderRadius: "8px",
            background: agent.lectureActive ? "#0f766e" : "#111827",
            border: "1px solid #00d4b8",
            color: "#5eead4",
            fontSize: "0.84rem",
            fontWeight: 600,
            cursor: canLaunch ? "pointer" : "not-allowed",
            opacity: canLaunch ? 1 : 0.5,
          }}
        >
          <Sparkles size={14} />
          Live Lecture
        </button>

        {/* Playback Controls when writing/lecturing */}
        {isBusy ? (
          <div style={{ display: "inline-flex", alignItems: "center", gap: "6px", marginLeft: "auto" }}>
            <button
              type="button"
              onClick={agent.togglePause}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                padding: "6px 10px",
                borderRadius: "7px",
                background: "#1e293b",
                border: "1px solid rgba(255,255,255,0.14)",
                color: "#f8fafc",
                fontSize: "0.78rem",
                cursor: "pointer",
              }}
            >
              {agent.isPaused ? <Play size={13} /> : <Pause size={13} />}
              {agent.isPaused ? "Resume" : "Pause"}
            </button>
            <button
              type="button"
              onClick={agent.showAllNow}
              title="Finish current part strokes immediately"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                padding: "6px 10px",
                borderRadius: "7px",
                background: "#1e293b",
                border: "1px solid rgba(255,255,255,0.14)",
                color: "#e2e8f0",
                fontSize: "0.78rem",
                cursor: "pointer",
              }}
            >
              <FastForward size={13} />
              Finish step
            </button>
            <button
              type="button"
              onClick={agent.stop}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                padding: "6px 10px",
                borderRadius: "7px",
                background: "#450a0a",
                border: "1px solid #dc2626",
                color: "#fecaca",
                fontSize: "0.78rem",
                cursor: "pointer",
              }}
            >
              <Square size={12} />
              Stop
            </button>
          </div>
        ) : null}

        <div style={{ display: "inline-flex", alignItems: "center", gap: "6px", marginLeft: isBusy ? "0" : "auto" }}>
          <button
            type="button"
            onClick={cycleSpeed}
            title="Cycle writing & speech speed"
            style={{
              padding: "6px 9px",
              borderRadius: "7px",
              background: "#161b2a",
              border: "1px solid rgba(255,255,255,0.12)",
              color: "#cbd5e1",
              fontSize: "0.78rem",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            {agent.playbackSpeed}x
          </button>
          <button
            type="button"
            onClick={() => agent.setVoiceEnabled(!agent.voiceEnabled)}
            title={agent.voiceEnabled ? "Mute tutor voice" : "Enable tutor voice"}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              padding: "6px 9px",
              borderRadius: "7px",
              background: "#161b2a",
              border: "1px solid rgba(255,255,255,0.12)",
              color: agent.voiceEnabled ? "#5eead4" : "#94a3b8",
              fontSize: "0.78rem",
              cursor: "pointer",
            }}
          >
            {agent.voiceEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
            {agent.voiceEnabled ? "Voice On" : "Mute"}
          </button>
          <button
            type="button"
            onClick={() => setShowSidebar((v) => !v)}
            style={{
              padding: "6px 9px",
              borderRadius: "7px",
              background: "#161b2a",
              border: "1px solid rgba(255,255,255,0.12)",
              color: "#cbd5e1",
              fontSize: "0.78rem",
              cursor: "pointer",
            }}
          >
            {showSidebar ? "Hide Tutor" : "Show Tutor"}
          </button>
        </div>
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
      <div style={{ display: "flex", gap: "12px", alignItems: "stretch" }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <OneNoteBoard
            pages={pages}
            selected={selectedPage}
            onSelect={setSelectedPage}
            pagesLabel="Sheets"
            onAddPage={handleAddPage}
            writeSpeed={agent.fastForwardActive ? 20 : agent.playbackSpeed}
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
            <div style={{ height: "156px", position: "relative", borderBottom: "1px solid rgba(255,255,255,0.08)", background: "#0b0d14" }}>
              <TutorCharacter3D
                mouthEnergyRef={agent.mouthEnergyRef}
                isSpeaking={agent.isSpeaking || agent.isWriting}
                isListening={agent.isStreaming}
              />
              <div
                style={{
                  position: "absolute",
                  bottom: "8px",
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
                    top: "8px",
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
