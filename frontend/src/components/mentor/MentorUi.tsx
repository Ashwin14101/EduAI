"use client";

import React from "react";
import { CheckCircle2 } from "lucide-react";

export const inputStyle: React.CSSProperties = {
  width: "100%",
  background: "#090a0e",
  border: "1px solid var(--border-strong)",
  borderRadius: "10px",
  padding: "9px 13px",
  color: "var(--fg)",
  fontSize: "0.9rem",
  outline: "none",
};

export const labelStyle: React.CSSProperties = {
  display: "block",
  fontSize: "0.8rem",
  color: "var(--fg-muted)",
  marginBottom: "6px",
};

export const pageStyle: React.CSSProperties = { paddingTop: "2.5rem", paddingBottom: "4rem" };

export function MentorHeader({
  badge,
  icon,
  title,
  accent,
  subtitle,
}: {
  badge: string;
  icon: React.ReactNode;
  title: string;
  accent: string;
  subtitle: string;
}) {
  return (
    <div style={{ maxWidth: "780px", marginBottom: "2rem" }}>
      <div className="badge badge-amber" style={{ marginBottom: "0.75rem" }}>
        {icon} {badge}
      </div>
      <h1
        className="font-serif"
        style={{ fontSize: "clamp(2rem, 4vw, 3rem)", fontWeight: 400, lineHeight: 1.12, marginBottom: "0.6rem" }}
      >
        {title} <span className="accent">{accent}</span>
      </h1>
      <p style={{ color: "var(--fg-muted)", fontSize: "1rem", lineHeight: 1.6 }}>{subtitle}</p>
    </div>
  );
}

export function StatusMessage({ message, error }: { message: string; error?: boolean }) {
  if (!message) return null;
  return (
    <div
      role={error ? "alert" : "status"}
      style={{ marginBottom: "1.25rem", fontSize: "0.86rem", color: error ? "#fb7185" : "#00d4b8" }}
    >
      {!error && <CheckCircle2 size={14} style={{ verticalAlign: "middle", marginRight: "6px" }} />}
      {message}
    </div>
  );
}

export function ProgressBar({ percent, label }: { percent: number; label: string }) {
  const clamped = Math.max(0, Math.min(100, percent));
  return (
    <div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={100}
        style={{ height: "8px", borderRadius: "999px", background: "rgba(255,255,255,0.08)", overflow: "hidden" }}
      >
        <div
          style={{
            width: `${clamped}%`,
            height: "100%",
            background: clamped >= 100 ? "var(--teal)" : "var(--accent-bright)",
            transition: "width 300ms var(--ease-out)",
          }}
        />
      </div>
    </div>
  );
}

export function formatDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}
