"use client";

import React, { useEffect, useState } from "react";
import { Sliders, ShieldCheck, Download, Trash2, ChevronDown, ChevronUp, RefreshCw, Video } from "lucide-react";
import { fetchHealth, getWebRtcConfigApi, HealthStatus, updateWebRtcConfigApi } from "@/lib/api";
import { CustomPersonaStudio } from "@/components/personalization/CustomPersonaStudio";

interface PreferenceItem {
  key: string;
  name: string;
  desc: string;
  enabled: boolean;
}

const DEFAULT_PREFS: PreferenceItem[] = [
  {
    key: "smart_hints",
    name: "Helpful Hints Before Answers",
    desc: "Guide you step by step instead of revealing full answers right away.",
    enabled: true,
  },
  {
    key: "celebrations",
    name: "Celebration Effects",
    desc: "Show confetti when you solve a problem or converge in 3D.",
    enabled: true,
  },
  {
    key: "hinglish_mode",
    name: "Hinglish Friendly Explanations",
    desc: "Allow conversational English + Hindi examples when selected.",
    enabled: true,
  },
];

export default function SettingsPage() {
  const [prefs, setPrefs] = useState<PreferenceItem[]>(DEFAULT_PREFS);
  const [dpdpAdult, setDpdpAdult] = useState<boolean>(true);
  const [privacyNotice, setPrivacyNotice] = useState<string>("");
  const [showDiagnostics, setShowDiagnostics] = useState<boolean>(false);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [tavusKey, setTavusKey] = useState<string>("");
  const [tavusReplicaId, setTavusReplicaId] = useState<string>("");
  const [tavusPersonaId, setTavusPersonaId] = useState<string>("");
  const [tavusStatus, setTavusStatus] = useState<string>("");
  const [tavusConfigured, setTavusConfigured] = useState<boolean>(false);

  const pingHealth = () => {
    fetchHealth()
      .then((h) => setHealth(h))
      .catch(() => setHealth(null));
  };

  useEffect(() => {
    pingHealth();
    getWebRtcConfigApi()
      .then((cfg) => {
        setTavusConfigured(cfg.configured);
        setTavusReplicaId(cfg.replica_id || "");
        setTavusPersonaId(cfg.persona_id || "");
        if (cfg.configured) {
          setTavusStatus(`Connected (${cfg.key_hint})`);
        }
      })
      .catch(() => {});
    try {
      const saved = localStorage.getItem("eduai_prefs_v3");
      if (saved) {
        const parsed = JSON.parse(saved) as Record<string, boolean>;
        setPrefs((prev) => prev.map((p) => ({ ...p, enabled: parsed[p.key] ?? p.enabled })));
      }
    } catch {
      // Ignore
    }
  }, []);

  const togglePref = (key: string) => {
    setPrefs((prev) => {
      const next = prev.map((p) => (p.key === key ? { ...p, enabled: !p.enabled } : p));
      try {
        localStorage.setItem("eduai_prefs_v3", JSON.stringify(Object.fromEntries(next.map((p) => [p.key, p.enabled]))));
      } catch {
        // Ignore
      }
      return next;
    });
  };

  const handleExportProfile = () => {
    const payload = {
      exported_at: new Date().toISOString(),
      consent_mode: dpdpAdult ? "adult_direct" : "parental_consent_required",
      biometric_emotion_tracking: false,
      preferences: Object.fromEntries(prefs.map((p) => [p.key, p.enabled])),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "my_eduai_data.json";
    a.click();
    URL.revokeObjectURL(url);
    setPrivacyNotice("Downloaded your personal learning data cleanly.");
  };

  const handleResetLocalData = () => {
    try {
      localStorage.removeItem("eduai_prefs_v3");
    } catch {
      // Ignore
    }
    setPrefs(DEFAULT_PREFS);
    setPrivacyNotice("Cleared your saved browser preferences.");
  };

  return (
    <div className="container" style={{ maxWidth: "820px", paddingTop: "3.5rem", paddingBottom: "5rem" }}>
      <header className="section-header reveal reveal-1" style={{ textAlign: "center", marginBottom: "3rem" }}>
        <span className="section-label">Preferences &amp; Privacy</span>
        <h1 className="section-title">
          Customize <span className="accent">Your Learning Experience</span>
        </h1>
        <p style={{ color: "var(--fg-muted)", fontSize: "1.05rem", maxWidth: "560px", margin: "0.75rem auto 0" }}>
          Choose how EduAI teaches you and stay in complete control of your personal study data.
        </p>
      </header>

      <div style={{ display: "flex", flexDirection: "column", gap: "2rem" }}>
        {/* Card 1: Learning Preferences */}
        <section className="card reveal reveal-2" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "4px" }}>
            <Sliders size={18} color="var(--accent-bright)" />
            <h2 className="font-serif" style={{ fontSize: "1.4rem", fontWeight: 400 }}>
              Learning Preferences
            </h2>
          </div>

          {prefs.map((item) => (
            <div key={item.key} className="toggle-row">
              <div>
                <strong style={{ fontSize: "0.92rem", color: "var(--fg)" }}>{item.name}</strong>
                <p style={{ fontSize: "0.82rem", color: "var(--fg-muted)", marginTop: "2px" }}>{item.desc}</p>
              </div>
              <label className="toggle-switch">
                <input type="checkbox" checked={item.enabled} onChange={() => togglePref(item.key)} />
                <span className="toggle-slider" />
              </label>
            </div>
          ))}
        </section>

        {/* Card 2: Data & Privacy Controls */}
        <section className="card reveal reveal-3" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <ShieldCheck size={18} color="var(--teal)" />
              <h2 className="font-serif" style={{ fontSize: "1.4rem", fontWeight: 400 }}>
                Privacy &amp; Your Data
              </h2>
            </div>
            <span className="badge badge-teal">Zero Camera / Emotion Tracking</span>
          </div>

          <div className="toggle-row">
            <div>
              <strong style={{ fontSize: "0.92rem" }}>Learner is 18 or older</strong>
              <p style={{ fontSize: "0.82rem", color: "var(--fg-muted)" }}>
                Switch off if under 18 so guardian consent protections remain enforced.
              </p>
            </div>
            <label className="toggle-switch">
              <input type="checkbox" checked={dpdpAdult} onChange={() => setDpdpAdult((v) => !v)} />
              <span className="toggle-slider" />
            </label>
          </div>

          <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
            <button onClick={handleExportProfile} className="btn btn-teal" style={{ flex: 1, borderRadius: "10px" }}>
              <Download size={15} /> Download My Data
            </button>
            <button onClick={handleResetLocalData} className="btn" style={{ color: "var(--danger)", borderRadius: "10px" }}>
              <Trash2 size={15} /> Clear Preferences
            </button>
          </div>

          {privacyNotice && (
            <div style={{ fontSize: "0.84rem", color: "var(--teal)" }}>{privacyNotice}</div>
          )}
        </section>

        {/* Real-Time Video Avatar (Tavus WebRTC) */}
        <section className="card reveal reveal-3" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <Video size={18} color="var(--teal)" />
              <h2 className="font-serif" style={{ fontSize: "1.4rem", fontWeight: 400 }}>
                Real-Time Video Avatar (Tavus WebRTC)
              </h2>
            </div>
            <span className={tavusConfigured ? "badge badge-teal" : "badge badge-amber"}>
              {tavusConfigured ? "WebRTC Enabled" : "Local 3D + VAD Fallback Active"}
            </span>
          </div>
          <p style={{ fontSize: "0.84rem", color: "var(--fg-muted)", lineHeight: 1.5 }}>
            Configure a Tavus CVI API key to stream a photorealistic WebRTC human interviewer during Mock Interviews. When empty, EduAI runs 100% locally via WebSocket VAD, Faster-Whisper STT, and a Three.js speaking avatar.
          </p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: "10px" }}>
            <input
              type="password"
              value={tavusKey}
              onChange={(e) => setTavusKey(e.target.value)}
              placeholder={tavusConfigured ? "Saved (paste to replace key)" : "TAVUS_API_KEY"}
              style={{ background: "#090a0e", border: "1px solid var(--border-strong)", borderRadius: "10px", padding: "9px 12px", color: "var(--fg)", fontSize: "0.84rem" }}
            />
            <input
              value={tavusReplicaId}
              onChange={(e) => setTavusReplicaId(e.target.value)}
              placeholder="Replica ID (e.g., rfb0463909e3)"
              style={{ background: "#090a0e", border: "1px solid var(--border-strong)", borderRadius: "10px", padding: "9px 12px", color: "var(--fg)", fontSize: "0.84rem" }}
            />
            <input
              value={tavusPersonaId}
              onChange={(e) => setTavusPersonaId(e.target.value)}
              placeholder="Persona ID (e.g., p735435f8c36)"
              style={{ background: "#090a0e", border: "1px solid var(--border-strong)", borderRadius: "10px", padding: "9px 12px", color: "var(--fg)", fontSize: "0.84rem" }}
            />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            <span style={{ fontSize: "0.8rem", color: "var(--fg-muted)" }}>{tavusStatus}</span>
            <button
              type="button"
              onClick={async () => {
                setTavusStatus("Testing Tavus connection…");
                try {
                  const res = await updateWebRtcConfigApi({
                    api_key: tavusKey,
                    replica_id: tavusReplicaId,
                    persona_id: tavusPersonaId,
                    test_connection: true,
                  });
                  setTavusConfigured(res.configured);
                  setTavusKey("");
                  if (res.verification?.ok) {
                    setTavusStatus(`Verified & ready (${res.key_hint})`);
                  } else {
                    setTavusStatus(res.verification?.detail || "Saved configuration.");
                  }
                } catch {
                  setTavusStatus("Could not reach backend to save settings.");
                }
              }}
              className="btn btn-primary"
              style={{ borderRadius: "10px", padding: "8px 16px", fontSize: "0.82rem" }}
            >
              Save &amp; Test WebRTC Key
            </button>
          </div>
        </section>

        {/* Custom AI Educator & Sora Host Studio */}
        <CustomPersonaStudio />

        {/* Optional Collapsible System Diagnostics */}
        <section className="reveal reveal-4">
          <button
            onClick={() => setShowDiagnostics((v) => !v)}
            className="btn"
            style={{ width: "100%", justifyContent: "space-between", background: "rgba(255,255,255,0.02)" }}
          >
            <span style={{ fontSize: "0.82rem", color: "var(--fg-muted)" }}>System Connection Details (Optional)</span>
            {showDiagnostics ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>

          {showDiagnostics && (
            <div className="card" style={{ marginTop: "0.75rem", padding: "1.2rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
                <span style={{ fontSize: "0.86rem", color: "var(--fg-muted)" }}>Backend Connection</span>
                <button onClick={pingHealth} className="btn" style={{ padding: "4px 10px", fontSize: "0.75rem" }}>
                  <RefreshCw size={12} /> Refresh
                </button>
              </div>
              <div className="grid-2" style={{ gap: "10px" }}>
                <div style={{ padding: "10px 12px", borderRadius: "8px", background: "rgba(255,255,255,0.025)", border: "1px solid var(--border)" }}>
                  <div style={{ fontSize: "0.74rem", color: "var(--fg-muted)" }}>Database</div>
                  <div style={{ fontSize: "0.9rem", fontWeight: 600, color: health?.database === "connected" ? "var(--teal)" : "var(--accent-bright)" }}>
                    {health ? health.database : "offline"}
                  </div>
                </div>
                <div style={{ padding: "10px 12px", borderRadius: "8px", background: "rgba(255,255,255,0.025)", border: "1px solid var(--border)" }}>
                  <div style={{ fontSize: "0.74rem", color: "var(--fg-muted)" }}>Fast Cache</div>
                  <div style={{ fontSize: "0.9rem", fontWeight: 600, color: health?.redis === "connected" ? "var(--teal)" : "var(--accent-bright)" }}>
                    {health ? health.redis : "local fallback"}
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
