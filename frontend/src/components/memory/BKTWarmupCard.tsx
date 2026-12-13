"use client";

import React, { useState } from "react";
import { Clock, Flame, CheckCircle2, ChevronDown, RefreshCw } from "lucide-react";
import type { WarmupRecap } from "@/lib/api";

interface BKTWarmupCardProps {
  recap: WarmupRecap;
  onDismiss?: () => void;
}

/**
 * BKTWarmupCard — renders the 60-second forgetting-curve login recap.
 * Shows how mastery decayed while the student was away, plus the weakest
 * skills recommended for review. Pure presentational component.
 */
export function BKTWarmupCard({ recap, onDismiss }: BKTWarmupCardProps) {
  const [expanded, setExpanded] = useState(false);

  const entries = Object.entries(recap.skill_decays);
  const reviewSkills = recap.recommended_review_skills;
  const maxDelta = entries.length
    ? Math.max(...entries.map(([, e]) => Math.abs(e.delta)))
    : 0;
  const needsReview = maxDelta > 0.1; // amber threshold

  return (
    <div
      className="card"
      style={{
        padding: "1rem 1.15rem",
        borderRadius: "16px",
        border: "1px solid rgba(245, 158, 11, 0.32)",
        background: "rgba(245, 158, 11, 0.08)",
        fontSize: "0.86rem",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <Clock size={16} color="#ffb700" />
          <span style={{ fontWeight: 600, color: "#fef3c7" }}>Knowledge Refresh</span>
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            style={{ background: "transparent", border: "none", color: "#fcd34d", cursor: "pointer", padding: "2px 6px" }}
          >
            ✕
          </button>
        )}
      </div>

      <p style={{ marginTop: "8px", fontSize: "0.8rem", lineHeight: 1.5, color: "rgba(254, 243, 199, 0.85)" }}>
        {recap.warmup_message}
      </p>

      <div
        style={{
          marginTop: "8px",
          display: "flex",
          alignItems: "center",
          gap: "8px",
          borderRadius: "8px",
          background: "rgba(0,0,0,0.25)",
          padding: "7px 11px",
        }}
      >
        <Flame size={14} color="#ffb700" />
        <span style={{ fontSize: "0.78rem", color: "#fef3c7" }}>
          Time away: <strong>{recap.elapsed_hours} hours</strong>
        </span>
      </div>

      <button
        type="button"
        onClick={() => setExpanded((s) => !s)}
        style={{
          marginTop: "8px",
          width: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          background: "transparent",
          border: "none",
          color: "rgba(253, 230, 138, 0.8)",
          fontSize: "0.76rem",
          padding: "4px 2px",
          cursor: "pointer",
        }}
      >
        <span>{expanded ? "Hide details" : `Show ${entries.length} skill change${entries.length === 1 ? "" : "s"}`}</span>
        <ChevronDown size={14} style={{ transform: expanded ? "rotate(180deg)" : "none", transition: "transform 0.2s" }} />
      </button>

      {expanded && (
        <ul style={{ listStyle: "none", marginTop: "6px", display: "flex", flexDirection: "column", gap: "5px" }}>
          {entries.map(([skill, e]) => (
            <li
              key={skill}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                borderRadius: "7px",
                background: "rgba(0,0,0,0.25)",
                padding: "6px 10px",
                fontSize: "0.76rem",
              }}
            >
              <span style={{ fontFamily: "var(--font-mono)", color: "#fef3c7" }}>{skill}</span>
              <span style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                <span style={{ color: "rgba(253, 230, 138, 0.65)" }}>{e.previous_mastery.toFixed(2)}</span>
                <span style={{ color: "#ffb700" }}>→</span>
                <span style={{ color: e.delta < 0 ? "#fca5a5" : "#6ee7b7" }}>{e.current_mastery.toFixed(2)}</span>
                <span style={{ fontSize: "0.68rem", color: e.delta < 0 ? "#f87171" : "#34d399" }}>
                  ({e.delta >= 0 ? "+" : ""}{e.delta.toFixed(3)})
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}

      <div style={{ marginTop: "10px", display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
        {needsReview && reviewSkills.length > 0 ? (
          <button type="button" className="btn btn-primary" style={{ padding: "6px 12px", fontSize: "0.76rem", borderRadius: "8px" }}>
            <RefreshCw size={13} />
            Review {reviewSkills.join(", ")}
          </button>
        ) : (
          <span className="badge badge-teal" style={{ padding: "5px 10px", fontSize: "0.75rem" }}>
            <CheckCircle2 size={13} />
            Mastery is solid — no review needed
          </span>
        )}
      </div>
    </div>
  );
}
