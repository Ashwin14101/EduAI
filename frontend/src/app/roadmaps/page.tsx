"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { GitBranch, Sparkles, ArrowRight, CheckCircle2, Play, Layers, RefreshCw } from "lucide-react";
import { fetchRoadmaps, generateCustomRoadmapApi, SubjectRoadmap } from "@/lib/api";

export default function RoadmapsPage() {
  const [roadmaps, setRoadmaps] = useState<Record<string, SubjectRoadmap & { title?: string; source?: string }>>({});
  const [activeSubject, setActiveSubject] = useState<string>("ai_engineering");
  const [selectedSkillId, setSelectedSkillId] = useState<number | null>(null);
  const [goalInput, setGoalInput] = useState("");
  const [levelInput, setLevelInput] = useState("intermediate");
  const [isGenerating, setIsGenerating] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [statusError, setStatusError] = useState(false);

  const loadAll = async () => {
    try {
      const data = await fetchRoadmaps();
      setRoadmaps(data.roadmaps || {});
      const keys = Object.keys(data.roadmaps || {});
      if (keys.length && !data.roadmaps[activeSubject]) {
        setActiveSubject(keys[0]);
      }
    } catch {
      // Keep current state
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleGenerateRoadmap = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goalInput.trim() || isGenerating) return;
    setIsGenerating(true);
    setStatusMsg("");
    setStatusError(false);
    try {
      const res = await generateCustomRoadmapApi({
        goal: goalInput.trim(),
        experience_level: levelInput,
        node_count: 8,
      });
      setRoadmaps((prev) => ({ ...prev, [res.subject]: res.roadmap }));
      setActiveSubject(res.subject);
      setSelectedSkillId(res.roadmap.skills?.[0]?.id ?? null);
      setGoalInput("");
      setStatusMsg(
        `Created a ${res.roadmap.total_skills}-topic roadmap (${res.roadmap.source === "omniroute_live" ? "Live AI" : "Preview"}).`
      );
    } catch (err: unknown) {
      setStatusError(true);
      setStatusMsg(err instanceof Error ? err.message : "Failed to generate roadmap");
    } finally {
      setIsGenerating(false);
    }
  };

  const active = roadmaps[activeSubject];
  const byId = new Map((active?.skills || []).map((s) => [s.id, s]));
  const rawTopo = active?.topological_order;
  const topoList = Array.isArray(rawTopo)
    ? rawTopo
    : Array.isArray((rawTopo as { topological_order?: number[] } | undefined)?.topological_order)
      ? (rawTopo as { topological_order: number[] }).topological_order
      : [];
  const orderedSkills =
    (topoList.length > 0
      ? topoList.map((id) => byId.get(id)).filter((s): s is NonNullable<typeof s> => Boolean(s))
      : []) ||
    [];
  const resolvedSkills = orderedSkills.length > 0 ? orderedSkills : active?.skills || [];
  const selectedSkill = selectedSkillId ? byId.get(selectedSkillId) || resolvedSkills[0] : resolvedSkills[0];

  return (
    <div className="container" style={{ paddingTop: "2.5rem", paddingBottom: "4rem" }}>
      {/* Header */}
      <div style={{ maxWidth: "780px", marginBottom: "2rem" }}>
        <div className="badge badge-amber" style={{ marginBottom: "0.75rem" }}>
          <GitBranch size={12} /> STEP-BY-STEP LEARNING PATHS
        </div>
        <h1 className="font-serif" style={{ fontSize: "clamp(2rem, 4vw, 3rem)", fontWeight: 400, lineHeight: 1.12, marginBottom: "0.6rem" }}>
          Learning <span className="accent">Roadmaps</span>
        </h1>
        <p style={{ color: "var(--fg-muted)", fontSize: "1rem", lineHeight: 1.6 }}>
          Pick a track or create your own roadmap. Click any topic to view prerequisites and start a visual lesson.
        </p>
      </div>

      {/* Live AI Custom Roadmap Generator */}
      <form
        onSubmit={handleGenerateRoadmap}
        className="card"
        style={{
          padding: "1.1rem 1.25rem",
          marginBottom: "1.75rem",
          display: "flex",
          gap: "10px",
          flexWrap: "wrap",
          alignItems: "center",
          borderColor: "rgba(255,183,0,0.3)",
        }}
      >
        <Sparkles size={17} color="#ffb700" />
        <input
          value={goalInput}
          onChange={(e) => setGoalInput(e.target.value)}
          placeholder="Generate a custom AI roadmap (e.g., LLM Inference Engineer, Quant Finance, Kubernetes SRE, JEE Physics)…"
          style={{
            flex: 1,
            minWidth: "240px",
            background: "#090a0e",
            border: "1px solid var(--border-strong)",
            borderRadius: "10px",
            padding: "9px 13px",
            color: "var(--fg)",
            fontSize: "0.88rem",
            outline: "none",
          }}
        />
        <select
          value={levelInput}
          onChange={(e) => setLevelInput(e.target.value)}
          style={{
            background: "#090a0e",
            border: "1px solid var(--border-strong)",
            borderRadius: "10px",
            padding: "9px 12px",
            color: "var(--fg)",
            fontSize: "0.84rem",
          }}
        >
          <option value="beginner">Beginner</option>
          <option value="intermediate">Intermediate</option>
          <option value="advanced">Advanced</option>
        </select>
        <button type="submit" disabled={isGenerating || !goalInput.trim()} className="btn btn-primary" style={{ borderRadius: "10px" }}>
          {isGenerating ? <RefreshCw size={14} /> : <Sparkles size={14} />}
          {isGenerating ? "Building Roadmap…" : "Generate Roadmap"}
        </button>
      </form>

      {statusMsg && (
        <div style={{ marginBottom: "1.25rem", fontSize: "0.84rem", color: statusError ? "#fb7185" : "#00d4b8" }}>
          <CheckCircle2 size={14} style={{ verticalAlign: "middle", marginRight: "6px" }} />
          {statusMsg}
        </div>
      )}

      {/* Track Tabs */}
      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "1.5rem" }}>
        {Object.entries(roadmaps).map(([key, map]) => {
          const isActive = key === activeSubject;
          return (
            <button
              key={key}
              type="button"
              onClick={() => {
                setActiveSubject(key);
                setSelectedSkillId(null);
              }}
              className={isActive ? "btn btn-primary" : "btn"}
              style={{ borderRadius: "999px", padding: "7px 14px", fontSize: "0.82rem" }}
            >
              {map.title || key.replace(/_/g, " ").toUpperCase()} ({map.total_skills})
            </button>
          );
        })}
      </div>

      {/* Roadmap Grid + Topic Details */}
      {active && (
        <div className="roadmap-grid">
          <div className="card" style={{ padding: "1.35rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
              <div style={{ fontWeight: 600, fontSize: "1rem", display: "flex", alignItems: "center", gap: "8px" }}>
                <Layers size={16} color="#00d4b8" /> Ordered Topics
              </div>
              <span className="badge badge-teal">{active.total_skills} Topics</span>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              {resolvedSkills.map((skill, idx) => {
                const isSelected = selectedSkill?.id === skill.id;
                const prereqNames = skill.prerequisites_json
                  .map((pid) => byId.get(pid)?.name)
                  .filter(Boolean);
                return (
                  <button
                    key={skill.id}
                    type="button"
                    onClick={() => setSelectedSkillId(skill.id)}
                    style={{
                      textAlign: "left",
                      padding: "12px 14px",
                      borderRadius: "12px",
                      border: isSelected ? "1px solid #ffb700" : "1px solid var(--border)",
                      background: isSelected ? "rgba(255,183,0,0.08)" : "rgba(255,255,255,0.025)",
                      cursor: "pointer",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "12px",
                    }}
                  >
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                        <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.75rem", color: "#ffb700" }}>
                          #{idx + 1}
                        </span>
                        <span style={{ fontWeight: 600, color: "var(--fg)", fontSize: "0.94rem" }}>{skill.name}</span>
                        {skill.estimated_hours && (
                          <span style={{ fontSize: "0.7rem", color: "#00d4b8", padding: "2px 7px", borderRadius: "999px", background: "rgba(0,212,184,0.1)" }}>
                            ~{skill.estimated_hours}h
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: "0.78rem", color: "var(--fg-muted)", marginTop: "4px" }}>
                        {prereqNames.length > 0 ? `Requires: ${prereqNames.join(" → ")}` : "Foundation Skill (No prerequisites)"}
                      </div>
                      {skill.description && (
                        <div style={{ fontSize: "0.77rem", color: "var(--fg-dim)", marginTop: "4px", lineHeight: 1.45 }}>
                          {skill.description}
                        </div>
                      )}
                    </div>
                    <ArrowRight size={15} color={isSelected ? "#ffb700" : "#64748b"} />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Action Panel */}
          {selectedSkill && (
            <div className="card" style={{ padding: "1.4rem", position: "sticky", top: "76px", display: "flex", flexDirection: "column", gap: "1rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                <span className="badge badge-amber">Selected Topic</span>
                {selectedSkill.estimated_hours && (
                  <span className="badge badge-teal">~{selectedSkill.estimated_hours} hrs</span>
                )}
              </div>
              <h2 className="font-serif" style={{ fontSize: "1.6rem", fontWeight: 400, lineHeight: 1.2 }}>
                {selectedSkill.name}
              </h2>
              <p style={{ fontSize: "0.86rem", color: "var(--fg-muted)", lineHeight: 1.6 }}>
                {selectedSkill.description ||
                  "Ordered so every prerequisite builds smoothly on the previous topic. Start a guided step-by-step lesson or visual breakdown anytime."}
              </p>
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                <Link
                  href={`/learn?q=${encodeURIComponent(`Teach me ${selectedSkill.name} clearly line by line`)}&mode=lecture`}
                  className="btn btn-primary"
                  style={{ justifyContent: "center", borderRadius: "10px" }}
                >
                  <Play size={14} /> Start Guided Lesson
                </Link>
                <Link
                  href={`/learn?q=${encodeURIComponent(`Explain ${selectedSkill.name} visually`)}`}
                  className="btn"
                  style={{ justifyContent: "center", borderRadius: "10px" }}
                >
                  <Sparkles size={14} /> Quick Visual Breakdown
                </Link>
                <Link href="/interviews" className="btn" style={{ justifyContent: "center", borderRadius: "10px" }}>
                  Practice Hiring Interview →
                </Link>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
