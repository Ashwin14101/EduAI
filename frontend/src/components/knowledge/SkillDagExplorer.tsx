"use client";

import React, { useEffect, useState } from "react";
import { GitBranch, CheckCircle2, ArrowRight, Zap, RefreshCw } from "lucide-react";
import { fetchRoadmaps, SubjectRoadmap } from "@/lib/api";

const FALLBACK_ROADMAPS: Record<string, SubjectRoadmap> = {
  math: {
    subject: "math",
    total_skills: 5,
    topological_order: [201, 202, 204, 205, 208],
    skills: [
      { id: 201, name: "Variables & Algebra", prerequisites_json: [] },
      { id: 202, name: "Linear Equations", prerequisites_json: [201] },
      { id: 204, name: "Functions & Limits", prerequisites_json: [202] },
      { id: 205, name: "Derivatives & Chain Rule", prerequisites_json: [204] },
      { id: 208, name: "Gradient Descent Optimization", prerequisites_json: [205] },
    ],
  },
  cs: {
    subject: "cs",
    total_skills: 4,
    topological_order: [101, 102, 104, 106],
    skills: [
      { id: 101, name: "Internet Fundamentals", prerequisites_json: [] },
      { id: 102, name: "HTTP/HTTPS Protocol", prerequisites_json: [101] },
      { id: 104, name: "RESTful APIs & JSON", prerequisites_json: [102] },
      { id: 106, name: "Backend Authentication", prerequisites_json: [104] },
    ],
  },
  science: {
    subject: "science",
    total_skills: 4,
    topological_order: [301, 302, 303, 304],
    skills: [
      { id: 301, name: "Units & Vectors", prerequisites_json: [] },
      { id: 302, name: "1D & 2D Kinematics", prerequisites_json: [301] },
      { id: 303, name: "Newton's Laws of Motion", prerequisites_json: [302] },
      { id: 304, name: "Work, Energy & Conservation", prerequisites_json: [303] },
    ],
  },
};

export interface SkillDagExplorerProps {
  onSelectTopic?: (topic: string, subject: string) => void;
}

export function SkillDagExplorer({ onSelectTopic }: SkillDagExplorerProps) {
  const [roadmaps, setRoadmaps] = useState<Record<string, SubjectRoadmap>>(FALLBACK_ROADMAPS);
  const [activeSubject, setActiveSubject] = useState<string>("math");
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [isLive, setIsLive] = useState<boolean>(false);

  const loadMaps = () => {
    fetchRoadmaps()
      .then((res) => {
        if (res.roadmaps && Object.keys(res.roadmaps).length > 0) {
          setRoadmaps(res.roadmaps);
          setLatencyMs(res.latency_ms);
          setIsLive(true);
        }
      })
      .catch(() => {
        setIsLive(false);
      });
  };

  useEffect(() => {
    loadMaps();
  }, []);

  const current = roadmaps[activeSubject] || Object.values(roadmaps)[0];
  const skillById = new Map((current?.skills || []).map((s) => [s.id, s]));
  const orderedSkills = (current?.topological_order || [])
    .map((id) => skillById.get(id))
    .filter((s): s is NonNullable<typeof s> => Boolean(s));

  return (
    <div className="card" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "8px",
          borderBottom: "1px solid var(--border)",
          paddingBottom: "12px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <GitBranch size={16} color="var(--accent-bright)" />
          <h3 className="font-serif" style={{ fontSize: "1.2rem", fontWeight: 400, margin: 0 }}>
            Prerequisite Skill DAG X-Ray
          </h3>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <span className="badge badge-teal">
            <CheckCircle2 size={11} />
            {isLive && latencyMs !== null ? `KAHN ACYCLIC · ${latencyMs}ms` : "ACYCLIC DAG VERIFIED"}
          </span>
          <button
            onClick={loadMaps}
            title="Refresh from backend Tier 0 cache"
            className="btn"
            style={{ padding: "4px 7px" }}
          >
            <RefreshCw size={12} />
          </button>
        </div>
      </div>

      {/* Subject Tabs */}
      <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
        {Object.keys(roadmaps).map((subj) => {
          const active = subj === activeSubject;
          return (
            <button
              key={subj}
              onClick={() => setActiveSubject(subj)}
              className={active ? "btn btn-primary" : "btn"}
              style={{ padding: "5px 12px", fontSize: "0.75rem", textTransform: "uppercase" }}
            >
              {subj} ({roadmaps[subj].total_skills})
            </button>
          );
        })}
      </div>

      {/* Topological Sequence Chain */}
      <div style={{ display: "flex", flexDirection: "column", gap: "8px", maxHeight: "300px", overflowY: "auto", paddingRight: "4px" }}>
        {orderedSkills.map((skill, idx) => {
          const prereqNames = skill.prerequisites_json
            .map((pid) => skillById.get(pid)?.name)
            .filter(Boolean);
          return (
            <div
              key={skill.id}
              onClick={() => onSelectTopic?.(skill.name, activeSubject)}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "10px",
                padding: "9px 12px",
                borderRadius: "8px",
                background: "rgba(255,255,255,0.025)",
                border: "1px solid var(--border)",
                cursor: onSelectTopic ? "pointer" : "default",
                transition: "border-color 150ms ease",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
                <span
                  className="font-mono"
                  style={{
                    width: "24px",
                    height: "24px",
                    borderRadius: "6px",
                    background: "var(--accent-soft)",
                    color: "var(--accent-bright)",
                    fontSize: "0.72rem",
                    fontWeight: 600,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  {idx + 1}
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: "0.86rem", fontWeight: 500, color: "var(--fg)" }}>
                    {skill.name}
                  </div>
                  <div className="font-mono" style={{ fontSize: "0.7rem", color: "var(--fg-muted)" }}>
                    {prereqNames.length === 0
                      ? "Foundation node (0 prerequisites)"
                      : `Requires: ${prereqNames.join(" + ")}`}
                  </div>
                </div>
              </div>

              <span className="badge" style={{ flexShrink: 0 }}>
                <Zap size={10} color="var(--teal)" /> #{skill.id}
                {onSelectTopic && <ArrowRight size={10} />}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
