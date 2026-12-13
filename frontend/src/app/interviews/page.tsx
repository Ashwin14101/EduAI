"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  Award,
  CheckCircle2,
  Code2,
  HelpCircle,
  Layers,
  MessageSquare,
  Mic,
  MicOff,
  PhoneOff,
  Plus,
  Send,
  Settings as SettingsIcon,
  Sparkles,
  Video as VideoIcon,
  VideoOff,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  createCustomHiringPersonaApi,
  endWebRtcInterviewApi,
  finishInterviewApi,
  generateHiringPortraitApi,
  getWebRtcConfigApi,
  HiringPersonaSummary,
  listHiringPersonasApi,
  runJailedPythonApi,
  startWebRtcInterviewApi,
  VisualDirective,
} from "@/lib/api";
import { DeliveryMetrics, LiveAvatarCall } from "@/components/interview/LiveAvatarCall";
import { DynamicVisualStage } from "@/components/interview/DynamicVisualStage";

interface TranscriptMsg {
  role: "interviewer" | "candidate";
  text: string;
  signalNote?: string;
}

export default function InterviewsPage() {
  const [personas, setPersonas] = useState<HiringPersonaSummary[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [activeCat, setActiveCat] = useState<string>("all");
  const [candidateLevel, setCandidateLevel] = useState<string>("Senior");
  const [tavusConfigured, setTavusConfigured] = useState<boolean>(false);

  // Custom Hiring Persona Builder Form
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [cName, setCName] = useState("");
  const [cCompany, setCCompany] = useState("");
  const [cRole, setCRole] = useState("");
  const [cStrictness, setCStrictness] = useState("high_bar");
  const [cJobDesc, setCJobDesc] = useState("");
  const [isCreatingCustom, setIsCreatingCustom] = useState(false);

  // Active Interview Session State
  const [sessionId, setSessionId] = useState<string>("");
  const [callMode, setCallMode] = useState<"tavus_webrtc" | "local_realtime">("local_realtime");
  const [conversationId, setConversationId] = useState<string>("");
  const [conversationUrl, setConversationUrl] = useState<string>("");
  const [wsUrl, setWsUrl] = useState<string>("");
  const [personaTitle, setPersonaTitle] = useState<string>("");
  const [selectedSlug, setSelectedSlug] = useState<string>("");
  const [isRefreshingPortrait, setIsRefreshingPortrait] = useState<boolean>(false);
  const [targetRole, setTargetRole] = useState<string>("");
  const [portraitUrl, setPortraitUrl] = useState<string>("");
  const [voiceId, setVoiceId] = useState<string>("en-US-AndrewNeural");
  const [openingMsg, setOpeningMsg] = useState<string>("");
  const [phase, setPhase] = useState<number>(1);
  const [phaseLabel, setPhaseLabel] = useState<string>("");
  const [transcript, setTranscript] = useState<TranscriptMsg[]>([]);
  const [isStarting, setIsStarting] = useState<boolean>(false);
  const [isFinishing, setIsFinishing] = useState<boolean>(false);

  // Dynamic AI Visual Directive ("Magic Canvas" pattern)
  const [visualDirective, setVisualDirective] = useState<VisualDirective>({ mode: "none", title: "" });
  const [showVisualPanel, setShowVisualPanel] = useState<boolean>(true);
  const [codeValue, setCodeValue] = useState<string>("def solve():\n    pass\n");
  const [codeStdout, setCodeStdout] = useState<string>("");
  const [isRunningCode, setIsRunningCode] = useState<boolean>(false);

  // Clean Meet-style Call Controls
  const [isMicOn, setIsMicOn] = useState<boolean>(true);
  const [isCamOn, setIsCamOn] = useState<boolean>(true);
  const [isAiMuted, setIsAiMuted] = useState<boolean>(false);
  const [showCaptions, setShowCaptions] = useState<boolean>(true);
  const [showTranscriptDrawer, setShowTranscriptDrawer] = useState<boolean>(false);
  const [typedFallbackInput, setTypedFallbackInput] = useState<string>("");
  const [queuedContext, setQueuedContext] = useState<string>("");
  const [callDuration, setCallDuration] = useState<number>(0);

  // Subtle background speech telemetry (surfaced cleanly in post-call report)
  const [metrics, setMetrics] = useState<DeliveryMetrics>({
    spokenWords: 0,
    wpm: 0,
    fillerCount: 0,
    fillerBreakdown: {},
    avgResponseLatencyMs: 0,
    clarityScore: 95,
  });

  // Post-Interview Committee + Speech Report
  const [scorecard, setScorecard] = useState<{
    verdict: string;
    overall_score: number;
    pillars: Array<{ name: string; score: number; evidence: string }>;
    strengths: string[];
    communication_coaching?: Array<{ quote: string; issue: string; suggested_rephrase: string }>;
    gaps_to_study: Array<{ topic: string; why: string }>;
  } | null>(null);

  const loadPersonas = async (cat = activeCat) => {
    try {
      const res = await listHiringPersonasApi(cat);
      setPersonas(res.personas || []);
      if (res.categories?.length && categories.length === 0) setCategories(res.categories);
    } catch {
      // Handled gracefully
    }
  };

  useEffect(() => {
    loadPersonas("all");
    getWebRtcConfigApi()
      .then((c) => setTavusConfigured(c.configured))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!sessionId || scorecard) return;
    const id = window.setInterval(() => setCallDuration((prev) => prev + 1), 1000);
    return () => clearInterval(id);
  }, [sessionId, scorecard]);

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60).toString().padStart(2, "0");
    const s = (secs % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  };

  const handleCategoryChange = (cat: string) => {
    setActiveCat(cat);
    loadPersonas(cat);
  };

  const handleCreateCustomPersona = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cName.trim() || !cRole.trim() || isCreatingCustom) return;
    setIsCreatingCustom(true);
    try {
      const res = await createCustomHiringPersonaApi({
        display_name: cName.trim(),
        company: cCompany.trim() || "Tech Company",
        role: cRole.trim(),
        category: "systems-design",
        strictness: cStrictness,
        job_description: cJobDesc.trim(),
        voice: "en-US-AndrewNeural",
      });
      setPersonas((prev) => [res.persona, ...prev]);
      setShowCustomForm(false);
      setCName("");
      setCCompany("");
      setCRole("");
      setCJobDesc("");
    } finally {
      setIsCreatingCustom(false);
    }
  };

  const handleStartCall = async (slug: string) => {
    setIsStarting(true);
    setScorecard(null);
    setCallDuration(0);
    setMetrics({
      spokenWords: 0,
      wpm: 0,
      fillerCount: 0,
      fillerBreakdown: {},
      avgResponseLatencyMs: 0,
      clarityScore: 95,
    });

    try {
      const res = await startWebRtcInterviewApi({
        persona_slug: slug,
        candidate_level: candidateLevel,
      });
      setSessionId(res.session_id);
      setSelectedSlug(slug);
      setCallMode(res.mode);
      setConversationId(res.conversation_id || "");
      setConversationUrl(res.conversation_url || "");
      setWsUrl(res.ws_url || "");
      setPersonaTitle(res.persona_title);
      setTargetRole(res.target_role || "");
      setPortraitUrl(res.portrait_url);
      setVoiceId(res.voice);
      setOpeningMsg(res.opening_message);
      setPhase(res.phase);
      setPhaseLabel(res.phase_label);
      setTranscript([{ role: "interviewer", text: res.opening_message }]);

      if (!res.portrait_url) {
        generateHiringPortraitApi(slug, res.target_role || res.problem_title)
          .then((p) => {
            if (p.portrait_url) setPortraitUrl(p.portrait_url);
          })
          .catch(() => {});
      }

      const directive = res.visual_directive || { mode: "none", title: "" };
      setVisualDirective(directive);
      setShowVisualPanel(directive.mode !== "none");
      if (directive.mode === "coding" && directive.coding?.starter_code) {
        setCodeValue(directive.coding.starter_code);
      } else {
        setCodeValue("def solve():\n    pass\n");
      }
      setCodeStdout("");
    } finally {
      setIsStarting(false);
    }
  };

  const handleVisualDirective = (nextDirective: VisualDirective) => {
    setVisualDirective(nextDirective);
    if (nextDirective.mode !== "none") {
      setShowVisualPanel(true);
      if (nextDirective.mode === "coding" && nextDirective.coding?.starter_code && !codeValue.trim()) {
        setCodeValue(nextDirective.coding.starter_code);
      }
    }
  };

  const handleRunSandboxCode = async () => {
    if (isRunningCode) return;
    setIsRunningCode(true);
    try {
      const res = await runJailedPythonApi(codeValue);
      setCodeStdout(res.success ? res.stdout || "(Executed cleanly, exit code 0)" : `Error:\n${res.stderr}`);
    } catch {
      setCodeStdout("Sandbox unavailable");
    } finally {
      setIsRunningCode(false);
    }
  };

  const handleFinishCall = async () => {
    if (!sessionId || isFinishing) return;
    setIsFinishing(true);
    if (callMode === "tavus_webrtc" && conversationId) {
      endWebRtcInterviewApi(conversationId).catch(() => {});
    }
    try {
      const res = await finishInterviewApi(sessionId, {
        spoken_words: metrics.spokenWords,
        wpm: metrics.wpm,
        filler_count: metrics.fillerCount,
        filler_breakdown: metrics.fillerBreakdown,
        avg_response_latency_ms: metrics.avgResponseLatencyMs,
        clarity_score: metrics.clarityScore,
      });
      setScorecard(res);
    } finally {
      setIsFinishing(false);
    }
  };

  const handleResetToLobby = () => {
    if (callMode === "tavus_webrtc" && conversationId) {
      endWebRtcInterviewApi(conversationId).catch(() => {});
    }
    setSessionId("");
    setScorecard(null);
    setVisualDirective({ mode: "none", title: "" });
  };

  // =========================================================================
  // VIEW 1: CLEAN INTERVIEW LOBBY
  // =========================================================================
  if (!sessionId) {
    return (
      <div className="container" style={{ paddingTop: "2.5rem", paddingBottom: "4.5rem" }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-end",
            flexWrap: "wrap",
            gap: "1.25rem",
            marginBottom: "2rem",
          }}
        >
          <div style={{ maxWidth: "700px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", marginBottom: "0.85rem" }}>
              <span className="badge badge-teal">
                {tavusConfigured ? "Live Video Avatar Ready" : "Live Voice + 3D Avatar"}
              </span>
              <Link href="/settings" className="btn" style={{ padding: "3px 10px", fontSize: "0.72rem", borderRadius: "999px" }}>
                <SettingsIcon size={11} /> {tavusConfigured ? "Video Settings" : "Video Setup"}
              </Link>
            </div>
            <h1
              className="font-serif"
              style={{ fontSize: "clamp(2.2rem, 4vw, 3.1rem)", fontWeight: 400, lineHeight: 1.12, marginBottom: "0.6rem" }}
            >
              Real-Time <span className="accent">AI Video Interviews</span>
            </h1>
            <p style={{ color: "var(--fg-muted)", fontSize: "0.98rem", lineHeight: 1.6 }}>
              Join a natural 1-on-1 spoken video interview with adaptive follow-up probing, automatic turn-taking, and question-aware coding or architecture workspaces.
            </p>
          </div>

          <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
            <select
              value={candidateLevel}
              onChange={(e) => setCandidateLevel(e.target.value)}
              style={{
                background: "#0d0f17",
                border: "1px solid var(--border-strong)",
                borderRadius: "12px",
                padding: "10px 14px",
                color: "var(--fg)",
                fontSize: "0.85rem",
              }}
            >
              <option value="Junior">Level: Junior / SWE-I</option>
              <option value="Mid-Level">Level: Mid-Level</option>
              <option value="Senior">Level: Senior</option>
              <option value="Staff">Level: Staff / Principal</option>
            </select>

            <button
              type="button"
              onClick={() => setShowCustomForm((p) => !p)}
              className="btn btn-primary"
              style={{ borderRadius: "12px", padding: "10px 16px" }}
            >
              <Plus size={15} /> Custom Interviewer
            </button>
          </div>
        </div>

        {showCustomForm && (
          <form
            onSubmit={handleCreateCustomPersona}
            className="card"
            style={{
              padding: "1.4rem",
              marginBottom: "1.75rem",
              borderColor: "rgba(255,183,0,0.35)",
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
              gap: "12px",
            }}
          >
            <input
              required
              value={cName}
              onChange={(e) => setCName(e.target.value)}
              placeholder="Interviewer Name (e.g., Elena Brooks)"
              style={{ background: "#07080c", border: "1px solid var(--border-strong)", borderRadius: "10px", padding: "10px 12px", color: "var(--fg)", fontSize: "0.86rem" }}
            />
            <input
              value={cCompany}
              onChange={(e) => setCCompany(e.target.value)}
              placeholder="Company (e.g., Stripe / Anthropic)"
              style={{ background: "#07080c", border: "1px solid var(--border-strong)", borderRadius: "10px", padding: "10px 12px", color: "var(--fg)", fontSize: "0.86rem" }}
            />
            <input
              required
              value={cRole}
              onChange={(e) => setCRole(e.target.value)}
              placeholder="Target Role (e.g., Senior Backend Engineer)"
              style={{ background: "#07080c", border: "1px solid var(--border-strong)", borderRadius: "10px", padding: "10px 12px", color: "var(--fg)", fontSize: "0.86rem" }}
            />
            <select
              value={cStrictness}
              onChange={(e) => setCStrictness(e.target.value)}
              style={{ background: "#07080c", border: "1px solid var(--border-strong)", borderRadius: "10px", padding: "10px 12px", color: "var(--fg)", fontSize: "0.86rem" }}
            >
              <option value="high_bar">Bar Raiser (Strict)</option>
              <option value="standard">Balanced Senior</option>
              <option value="supportive">Supportive Coaching</option>
            </select>
            <textarea
              value={cJobDesc}
              onChange={(e) => setCJobDesc(e.target.value)}
              rows={2}
              placeholder="Paste target job description or topics to probe…"
              style={{ gridColumn: "1 / -1", background: "#07080c", border: "1px solid var(--border-strong)", borderRadius: "10px", padding: "10px 12px", color: "var(--fg)", fontSize: "0.86rem" }}
            />
            <div style={{ gridColumn: "1 / -1", display: "flex", justifyContent: "flex-end", gap: "10px" }}>
              <button type="button" onClick={() => setShowCustomForm(false)} className="btn">Cancel</button>
              <button type="submit" disabled={isCreatingCustom} className="btn btn-primary">
                <Sparkles size={14} /> {isCreatingCustom ? "Saving…" : "Save Interviewer"}
              </button>
            </div>
          </form>
        )}

        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "1.5rem" }}>
          {["all", ...categories].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => handleCategoryChange(cat)}
              className={activeCat === cat ? "btn btn-primary" : "btn"}
              style={{ borderRadius: "999px", padding: "6px 15px", fontSize: "0.8rem", textTransform: "capitalize" }}
            >
              {cat === "all" ? `All Roles (${personas.length})` : cat.replace(/-/g, " ")}
            </button>
          ))}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(310px, 1fr))", gap: "16px" }}>
          {personas.map((p) => (
            <div
              key={p.slug}
              className="card"
              style={{ padding: "1.35rem", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: "14px", borderRadius: "16px" }}
            >
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                  <span className={p.is_custom ? "badge badge-amber" : "badge badge-teal"}>{p.category.toUpperCase()}</span>
                  <span style={{ fontSize: "0.75rem", color: "var(--fg-dim)" }}>{p.difficulty}</span>
                </div>
                <h3 style={{ fontSize: "1.05rem", fontWeight: 600, marginBottom: "6px" }}>{p.title}</h3>
                <p style={{ fontSize: "0.83rem", color: "var(--fg-muted)", lineHeight: 1.55 }}>{p.description}</p>
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: "10px", borderTop: "1px solid var(--border)" }}>
                <span style={{ fontSize: "0.75rem", color: "var(--fg-dim)" }}>{p.target_role}</span>
                <button
                  type="button"
                  onClick={() => handleStartCall(p.slug)}
                  disabled={isStarting}
                  className="btn btn-primary"
                  style={{ padding: "7px 16px", fontSize: "0.82rem", borderRadius: "999px" }}
                >
                  <VideoIcon size={13} /> Join Video Call
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: POST-INTERVIEW COMMITTEE + COMMUNICATION COACHING REPORT
  // =========================================================================
  if (scorecard) {
    return (
      <div className="container" style={{ paddingTop: "2.5rem", paddingBottom: "4.5rem", maxWidth: "960px" }}>
        <div className="card" style={{ padding: "2rem", borderRadius: "20px", display: "flex", flexDirection: "column", gap: "1.6rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "1rem" }}>
            <div>
              <span className="badge badge-teal">HIRING COMMITTEE & DELIVERY REPORT</span>
              <h2 className="font-serif" style={{ fontSize: "2.3rem", fontWeight: 400, marginTop: "6px" }}>
                Verdict: <span className="accent">{scorecard.verdict}</span>
              </h2>
              <p style={{ color: "var(--fg-muted)", fontSize: "0.86rem" }}>
                {personaTitle} ({candidateLevel}) • Call Duration: {formatTime(callDuration)}
              </p>
            </div>
            <div style={{ textAlign: "right" }}>
              <div style={{ fontSize: "2.4rem", fontWeight: 700, color: "#ffb700" }}>
                {scorecard.overall_score}<span style={{ fontSize: "1.1rem", color: "var(--fg-dim)" }}>/100</span>
              </div>
              <div style={{ fontSize: "0.78rem", color: "var(--fg-muted)" }}>Composite Score</div>
            </div>
          </div>

          <div style={{ padding: "1.2rem", borderRadius: "14px", background: "rgba(255,183,0,0.04)", border: "1px solid rgba(255,183,0,0.2)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "12px" }}>
              <Activity size={17} color="#ffb700" />
              <h3 style={{ fontSize: "1rem", fontWeight: 600 }}>Speech & Communication Telemetry</h3>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))", gap: "10px" }}>
              <div style={{ padding: "10px 12px", borderRadius: "10px", background: "rgba(255,255,255,0.03)", border: "1px solid var(--border)" }}>
                <div style={{ fontSize: "0.74rem", color: "var(--fg-muted)" }}>Spoken Output</div>
                <div style={{ fontSize: "1.25rem", fontWeight: 700, color: "#00d4b8" }}>{metrics.spokenWords} words</div>
              </div>
              <div style={{ padding: "10px 12px", borderRadius: "10px", background: "rgba(255,255,255,0.03)", border: "1px solid var(--border)" }}>
                <div style={{ fontSize: "0.74rem", color: "var(--fg-muted)" }}>Pace</div>
                <div style={{ fontSize: "1.25rem", fontWeight: 700, color: "#ffb700" }}>{metrics.wpm || 130} WPM</div>
              </div>
              <div style={{ padding: "10px 12px", borderRadius: "10px", background: "rgba(255,255,255,0.03)", border: "1px solid var(--border)" }}>
                <div style={{ fontSize: "0.74rem", color: "var(--fg-muted)" }}>Filler Crutches</div>
                <div style={{ fontSize: "1.25rem", fontWeight: 700, color: metrics.fillerCount > 5 ? "#ef4444" : "#00d4b8" }}>{metrics.fillerCount}</div>
              </div>
              <div style={{ padding: "10px 12px", borderRadius: "10px", background: "rgba(255,255,255,0.03)", border: "1px solid var(--border)" }}>
                <div style={{ fontSize: "0.74rem", color: "var(--fg-muted)" }}>Clarity Index</div>
                <div style={{ fontSize: "1.25rem", fontWeight: 700, color: "#00d4b8" }}>{metrics.clarityScore}%</div>
              </div>
            </div>
          </div>

          {scorecard.communication_coaching && scorecard.communication_coaching.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              <h4 style={{ fontSize: "0.92rem", color: "#ffb700" }}>Targeted Rephrasing Suggestions</h4>
              {scorecard.communication_coaching.map((c, idx) => (
                <div key={idx} style={{ padding: "12px", borderRadius: "12px", border: "1px solid var(--border)", background: "rgba(255,255,255,0.02)", fontSize: "0.82rem", lineHeight: 1.5 }}>
                  <div style={{ color: "var(--fg-muted)" }}>Issue: {c.issue}</div>
                  <div style={{ color: "#00d4b8", marginTop: "4px" }}>Stronger Delivery: “{c.suggested_rephrase}”</div>
                </div>
              ))}
            </div>
          )}

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: "12px" }}>
            {scorecard.pillars.map((p) => (
              <div key={p.name} style={{ padding: "14px", borderRadius: "14px", border: "1px solid var(--border)", background: "rgba(255,255,255,0.02)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
                  <strong style={{ fontSize: "0.9rem" }}>{p.name}</strong>
                  <span style={{ color: "#00d4b8", fontWeight: 700 }}>{p.score}/4</span>
                </div>
                <p style={{ fontSize: "0.8rem", color: "var(--fg-muted)", lineHeight: 1.5 }}>{p.evidence}</p>
              </div>
            ))}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "14px" }}>
            <div>
              <h4 style={{ fontSize: "0.9rem", color: "#00d4b8", marginBottom: "8px", display: "flex", alignItems: "center", gap: "6px" }}>
                <CheckCircle2 size={15} /> Observed Strengths
              </h4>
              <ul style={{ paddingLeft: "1.1rem", fontSize: "0.84rem", color: "var(--fg-muted)", lineHeight: 1.6 }}>
                {scorecard.strengths.map((s, i) => <li key={i}>{s}</li>)}
              </ul>
            </div>
            <div>
              <h4 style={{ fontSize: "0.9rem", color: "#ffb700", marginBottom: "8px" }}>Recommended Practice</h4>
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                {scorecard.gaps_to_study.map((g, i) => (
                  <Link
                    key={i}
                    href={`/learn?q=${encodeURIComponent(`Teach me ${g.topic} step by step`)}&mode=lecture`}
                    className="btn"
                    style={{ justifyContent: "space-between", padding: "8px 12px", fontSize: "0.82rem", borderRadius: "10px" }}
                  >
                    <span>{g.topic}</span>
                    <span style={{ color: "#ffb700" }}>Study Now →</span>
                  </Link>
                ))}
              </div>
            </div>
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end", paddingTop: "0.8rem", borderTop: "1px solid var(--border)" }}>
            <button type="button" onClick={handleResetToLobby} className="btn btn-primary" style={{ borderRadius: "999px", padding: "9px 20px" }}>
              Back to Interview Lobby
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW 3: CLEAN 1-ON-1 REAL-TIME VIDEO CALL (+ ADAPTIVE VISUAL STAGE)
  // =========================================================================
  const hasActiveVisual = visualDirective.mode !== "none" && showVisualPanel;

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "calc(100vh - 64px)", background: "#05060a", overflow: "hidden" }}>
      {/* Minimal Call Header */}
      <header
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "8px 18px",
          background: "rgba(9, 11, 17, 0.94)",
          borderBottom: "1px solid var(--border)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "0.74rem", fontWeight: 600, color: "#fca5a5" }}>
            <span className="pulse-live-dot" /> {callMode === "tavus_webrtc" ? "WEBRTC" : "LIVE CALL"}
          </span>
          <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.82rem", color: "var(--fg-muted)" }}>
            {formatTime(callDuration)}
          </span>
          <span className="badge badge-teal" style={{ fontSize: "0.72rem" }}>{phaseLabel || `Phase ${phase}/4`}</span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <button
            type="button"
            onClick={() => setShowTranscriptDrawer((p) => !p)}
            className="btn"
            style={{ padding: "5px 11px", fontSize: "0.76rem", borderRadius: "999px" }}
          >
            <MessageSquare size={13} /> Transcript ({transcript.length})
          </button>
          <button
            type="button"
            onClick={handleFinishCall}
            disabled={isFinishing}
            className="btn btn-primary"
            style={{ padding: "5px 13px", fontSize: "0.76rem", borderRadius: "999px" }}
          >
            <Award size={13} /> {isFinishing ? "Scoring…" : "Finish & Score"}
          </button>
        </div>
      </header>

      {/* Main Stage: Pure 1-on-1 Video by default, smoothly slides open AI Visual Workspace when triggered */}
      <div style={{ flex: 1, minHeight: 0, display: "flex", padding: "14px", gap: "14px", overflow: "hidden" }}>
        <div style={{ flex: 1, minWidth: 0, height: "100%" }}>
          <LiveAvatarCall
            sessionId={sessionId}
            mode={callMode}
            conversationUrl={conversationUrl}
            wsUrl={wsUrl}
            personaTitle={personaTitle}
            targetRole={targetRole}
            voice={voiceId}
            openingMessage={openingMsg}
            portraitUrl={portraitUrl}
            isMicOn={isMicOn}
            isCamOn={isCamOn}
            isAiMuted={isAiMuted}
            showCaptions={showCaptions}
            codeValue={codeValue}
            codeStdout={codeStdout}
            queuedCandidateContext={queuedContext}
            isRefreshingPortrait={isRefreshingPortrait}
            onRefreshPortrait={() => {
              if (!selectedSlug || isRefreshingPortrait) return;
              setIsRefreshingPortrait(true);
              generateHiringPortraitApi(selectedSlug, targetRole || personaTitle, true)
                .then((p) => {
                  if (p.portrait_url) setPortraitUrl(p.portrait_url);
                })
                .catch(() => {})
                .finally(() => setIsRefreshingPortrait(false));
            }}
            onConsumeQueuedContext={() => setQueuedContext("")}
            onTranscriptUpdate={(entry) => setTranscript((prev) => [...prev, entry])}
            onPhaseChange={(nextPhase, nextLabel) => {
              setPhase(nextPhase);
              setPhaseLabel(nextLabel);
            }}
            onVisualDirective={handleVisualDirective}
            onMetricsUpdate={setMetrics}
          />
        </div>

        {hasActiveVisual && (
          <div style={{ width: "min(520px, 46%)", minWidth: "340px", height: "100%" }}>
            <DynamicVisualStage
              directive={visualDirective}
              codeValue={codeValue}
              onCodeChange={setCodeValue}
              codeStdout={codeStdout}
              onRunCode={handleRunSandboxCode}
              isRunningCode={isRunningCode}
              onDiscussVisual={(text) => setQueuedContext(text)}
              onClose={() => setShowVisualPanel(false)}
            />
          </div>
        )}

        {/* Collapsible Transcript & Noisy-Environment Fallback Drawer */}
        {showTranscriptDrawer && (
          <aside
            style={{
              width: "340px",
              height: "100%",
              background: "#080a10",
              borderRadius: "16px",
              border: "1px solid var(--border)",
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
            }}
          >
            <div style={{ padding: "10px 14px", borderBottom: "1px solid var(--border)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: "0.84rem", fontWeight: 600 }}>Live Call Transcript</span>
              <button type="button" onClick={() => setShowTranscriptDrawer(false)} className="btn" style={{ padding: "4px 6px" }}>
                <X size={14} />
              </button>
            </div>
            <div style={{ flex: 1, overflowY: "auto", padding: "12px", display: "flex", flexDirection: "column", gap: "8px" }}>
              {transcript.map((m, idx) => (
                <div
                  key={idx}
                  style={{
                    alignSelf: m.role === "candidate" ? "flex-end" : "flex-start",
                    maxWidth: "88%",
                    padding: "8px 11px",
                    borderRadius: "10px",
                    background: m.role === "candidate" ? "var(--accent-soft)" : "rgba(255,255,255,0.04)",
                    border: m.role === "candidate" ? "1px solid rgba(255,183,0,0.3)" : "1px solid var(--border)",
                    fontSize: "0.8rem",
                    lineHeight: 1.45,
                  }}
                >
                  {m.text}
                </div>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!typedFallbackInput.trim()) return;
                setQueuedContext(typedFallbackInput.trim());
                setTypedFallbackInput("");
              }}
              style={{ padding: "10px", borderTop: "1px solid var(--border)", display: "flex", gap: "6px" }}
            >
              <input
                value={typedFallbackInput}
                onChange={(e) => setTypedFallbackInput(e.target.value)}
                placeholder="Type only if mic is unavailable…"
                style={{ flex: 1, background: "#05060a", border: "1px solid var(--border)", borderRadius: "8px", padding: "7px 10px", color: "var(--fg)", fontSize: "0.78rem" }}
              />
              <button type="submit" className="btn btn-primary" style={{ padding: "7px 10px", borderRadius: "8px" }}>
                <Send size={13} />
              </button>
            </form>
          </aside>
        )}
      </div>

      {/* Single Clean Floating Meet-Style Bottom Control Bar */}
      <footer style={{ display: "flex", justifyContent: "center", padding: "10px 16px 14px", background: "rgba(5, 6, 10, 0.96)" }}>
        <div className="meeting-dock-bar">
          <button
            type="button"
            onClick={() => setIsMicOn((v) => !v)}
            className={`dock-btn ${!isMicOn ? "dock-btn-danger" : ""}`}
            title={isMicOn ? "Mute Mic" : "Unmute Mic"}
          >
            {isMicOn ? <Mic size={18} /> : <MicOff size={18} />}
          </button>

          <button
            type="button"
            onClick={() => setIsCamOn((v) => !v)}
            className={`dock-btn ${!isCamOn ? "dock-btn-danger" : ""}`}
            title={isCamOn ? "Turn Camera Off" : "Turn Camera On"}
          >
            {isCamOn ? <VideoIcon size={18} /> : <VideoOff size={18} />}
          </button>

          <button
            type="button"
            onClick={() => setIsAiMuted((v) => !v)}
            className="dock-btn"
            title={isAiMuted ? "Unmute Interviewer Voice" : "Mute Interviewer Voice"}
          >
            {isAiMuted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>

          <button
            type="button"
            onClick={() => setShowCaptions((v) => !v)}
            className={`dock-btn ${showCaptions ? "dock-btn-active" : ""}`}
            title="Toggle Live Captions"
          >
            <MessageSquare size={17} />
          </button>

          <button
            type="button"
            onClick={() => {
              if (visualDirective.mode === "none") {
                setVisualDirective({
                  mode: "coding",
                  title: "Scratch Coding Workspace",
                  coding: {
                    title: "Scratch Coding Workspace",
                    prompt: "Use this Python workspace anytime you want to trace code or run tests aloud.",
                    starter_code: codeValue,
                    test_cases: [],
                  },
                });
                setShowVisualPanel(true);
              } else {
                setShowVisualPanel((v) => !v);
              }
            }}
            className={`dock-btn ${hasActiveVisual ? "dock-btn-active" : ""}`}
            title="Toggle Interactive Coding / Visual Workspace"
          >
            {visualDirective.mode === "architecture" ? <Layers size={18} /> : <Code2 size={18} />}
          </button>

          <button
            type="button"
            onClick={() => setQueuedContext("Could you give me a subtle nudge on what constraint to prioritize next?")}
            className="dock-btn"
            title="Ask for a Hint"
          >
            <HelpCircle size={18} />
          </button>

          <button
            type="button"
            onClick={handleFinishCall}
            className="dock-btn dock-btn-danger"
            title="End Call & Score"
            style={{ width: "48px", height: "48px" }}
          >
            <PhoneOff size={20} />
          </button>
        </div>
      </footer>
    </div>
  );
}
