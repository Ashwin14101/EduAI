"use client";

import React, { useEffect, useState } from "react";
import { Sparkles, CheckCircle2, UserPlus, RefreshCw } from "lucide-react";
import {
  createEducatorPersonaApi,
  EducatorPersonaItem,
  fetchPersonasApi,
  generateEducatorPortraitApi,
  VoiceOption,
} from "@/lib/api";

export function CustomPersonaStudio() {
  const [personas, setPersonas] = useState<EducatorPersonaItem[]>([]);
  const [voices, setVoices] = useState<VoiceOption[]>([]);
  const [name, setName] = useState("");
  const [tone, setTone] = useState("encouraging");
  const [style, setStyle] = useState("visual");
  const [voice, setVoice] = useState("en-US-AndrewNeural");
  const [instructions, setInstructions] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [refreshingSlug, setRefreshingSlug] = useState<string>("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    fetchPersonasApi()
      .then((res) => {
        setPersonas(res.personas || []);
        setVoices(res.voices || []);
        if (res.voices?.length) setVoice(res.voices[0].id);
      })
      .catch(() => {});
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !instructions.trim() || isSaving) return;
    setIsSaving(true);
    setNotice("");
    try {
      const res = await createEducatorPersonaApi({
        display_name: name.trim(),
        tone,
        learning_style: style,
        voice,
        teaching_instructions: instructions.trim(),
        generate_portrait: true,
      });
      setPersonas((prev) => [...prev, res.persona]);
      setName("");
      setInstructions("");
      setNotice(`Saved custom AI Educator '${res.persona.display_name}'! Select them anytime on Ask & Lecture.`);
    } catch {
      setNotice("Could not save persona while backend is offline.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleRefreshAvatar = async (persona: EducatorPersonaItem) => {
    if (refreshingSlug) return;
    setRefreshingSlug(persona.slug);
    try {
      const res = await generateEducatorPortraitApi(persona.slug, persona.tagline || persona.tone, true);
      if (res.portrait_url) {
        setPersonas((prev) =>
          prev.map((p) => (p.slug === persona.slug ? { ...p, portrait_url: res.portrait_url } : p))
        );
        setNotice(`Updated studio avatar for ${persona.display_name} (${res.source || "ready"}).`);
      }
    } catch {
      setNotice("Could not refresh avatar while backend is offline.");
    } finally {
      setRefreshingSlug("");
    }
  };

  return (
    <section className="card" style={{ display: "flex", flexDirection: "column", gap: "1.1rem" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <UserPlus size={18} color="#ffb700" />
          <h2 className="font-serif" style={{ fontSize: "1.45rem", fontWeight: 400 }}>
            Custom AI Educator &amp; Avatar Studio
          </h2>
        </div>
        <span className="badge badge-amber">{personas.length} Active Personas</span>
      </div>

      <p style={{ fontSize: "0.86rem", color: "var(--fg-muted)", lineHeight: 1.55 }}>
        Build your own teaching mentor with custom voice synthesis, pedagogical rules, and a cached studio portrait.
      </p>

      {/* Active Personas Avatar Gallery */}
      {personas.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(195px, 1fr))", gap: "10px" }}>
          {personas.map((p) => (
            <div
              key={p.slug}
              style={{
                padding: "10px",
                borderRadius: "12px",
                background: "rgba(255,255,255,0.025)",
                border: "1px solid var(--border)",
                display: "flex",
                flexDirection: "column",
                gap: "8px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <img
                  src={p.portrait_url || ""}
                  alt={p.display_name}
                  style={{
                    width: "44px",
                    height: "44px",
                    borderRadius: "999px",
                    objectFit: "cover",
                    border: "1.5px solid rgba(0,212,184,0.45)",
                    background: "#0d111a",
                    flexShrink: 0,
                  }}
                />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: "0.84rem", fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {p.display_name}
                  </div>
                  <div style={{ fontSize: "0.7rem", color: "var(--fg-dim)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {p.learning_style} · {p.tone}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleRefreshAvatar(p)}
                disabled={Boolean(refreshingSlug)}
                className="btn"
                style={{ padding: "5px 9px", fontSize: "0.72rem", borderRadius: "8px", justifyContent: "center" }}
              >
                <RefreshCw size={11} /> {refreshingSlug === p.slug ? "Generating…" : "Refresh Avatar"}
              </button>
            </div>
          ))}
        </div>
      )}

      <form onSubmit={handleCreate} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: "10px" }}>
        <input
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Mentor Name (e.g., Prof. Feynman Bot)"
          style={{ background: "#090a0e", border: "1px solid var(--border-strong)", borderRadius: "9px", padding: "9px 12px", color: "var(--fg)", fontSize: "0.86rem" }}
        />
        <select
          value={style}
          onChange={(e) => setStyle(e.target.value)}
          style={{ background: "#090a0e", border: "1px solid var(--border-strong)", borderRadius: "9px", padding: "9px 12px", color: "var(--fg)", fontSize: "0.86rem" }}
        >
          <option value="visual">Visual & Spatial</option>
          <option value="step_by_step">Step-by-Step Procedural</option>
          <option value="intuition_first">First-Principles Stories</option>
          <option value="concise">Rigorous / Concise</option>
        </select>
        <select
          value={voice}
          onChange={(e) => setVoice(e.target.value)}
          style={{ background: "#090a0e", border: "1px solid var(--border-strong)", borderRadius: "9px", padding: "9px 12px", color: "var(--fg)", fontSize: "0.86rem" }}
        >
          {voices.length > 0 ? (
            voices.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))
          ) : (
            <option value="en-US-AndrewNeural">Andrew (US English)</option>
          )}
        </select>
        <select
          value={tone}
          onChange={(e) => setTone(e.target.value)}
          style={{ background: "#090a0e", border: "1px solid var(--border-strong)", borderRadius: "9px", padding: "9px 12px", color: "var(--fg)", fontSize: "0.86rem" }}
        >
          <option value="encouraging">Warm & Encouraging</option>
          <option value="analytical">Analytical & Direct</option>
          <option value="playful">Socratic & Curious</option>
        </select>

        <textarea
          required
          rows={2}
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
          placeholder="How should this AI teach? e.g., 'Explain every line of math or code using hardware/physics intuition and pause for checks.'"
          style={{
            gridColumn: "1 / -1",
            background: "#090a0e",
            border: "1px solid var(--border-strong)",
            borderRadius: "9px",
            padding: "9px 12px",
            color: "var(--fg)",
            fontSize: "0.86rem",
          }}
        />
        <div style={{ gridColumn: "1 / -1", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          <span style={{ fontSize: "0.8rem", color: "#00d4b8" }}>
            {notice && (
              <>
                <CheckCircle2 size={13} style={{ verticalAlign: "middle", marginRight: "5px" }} />
                {notice}
              </>
            )}
          </span>
          <button type="submit" disabled={isSaving} className="btn btn-primary" style={{ borderRadius: "10px" }}>
            <Sparkles size={14} /> {isSaving ? "Creating Portrait & Persona…" : "Create AI Persona"}
          </button>
        </div>
      </form>
    </section>
  );
}
