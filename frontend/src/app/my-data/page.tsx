"use client";

import React, { useEffect, useState } from "react";
import { Download, ShieldCheck, Trash2, Save } from "lucide-react";
import { MentorDataExport, deleteMyData, getMyData, saveMentorProfile } from "@/lib/mentorApi";
import {
  MentorHeader,
  ProgressBar,
  StatusMessage,
  formatDate,
  inputStyle,
  labelStyle,
  pageStyle,
} from "@/components/mentor/MentorUi";

export default function MyDataPage() {
  const [data, setData] = useState<MentorDataExport | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [dailyMinutes, setDailyMinutes] = useState(45);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);

  const report = (text: string, error = false) => {
    setMessage(text);
    setIsError(error);
  };

  const load = async () => {
    const d = await getMyData();
    setData(d);
    setDisplayName(d.profile.display_name);
    setDailyMinutes(d.profile.daily_minutes);
  };

  useEffect(() => {
    load().catch(() => report("Could not load your data. Check that the backend is running.", true));
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await saveMentorProfile({ display_name: displayName.trim(), daily_minutes: dailyMinutes });
      await load();
      report("Profile saved.");
    } catch (err: unknown) {
      report(err instanceof Error ? err.message : "Could not save your profile.", true);
    } finally {
      setBusy(false);
    }
  };

  const handleExport = () => {
    if (!data) return;
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "eduai-my-data.json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    report("Export downloaded as eduai-my-data.json.");
  };

  const handleDelete = async () => {
    if (busy) return;
    if (!window.confirm("Delete all mentor data? This removes your plan, streak, goals, reflections and skill mastery. It cannot be undone.")) {
      return;
    }
    setBusy(true);
    try {
      const res = await deleteMyData();
      const total = Object.values(res.deleted_rows).reduce((sum, n) => sum + n, 0);
      await load();
      report(`All mentor data deleted (${total} records removed).`);
    } catch (err: unknown) {
      report(err instanceof Error ? err.message : "Could not delete your data.", true);
    } finally {
      setBusy(false);
    }
  };

  const masteryEntries = Object.entries(data?.skill_mastery ?? {}).sort((a, b) => a[0].localeCompare(b[0]));

  return (
    <div className="container" style={pageStyle}>
      <MentorHeader
        badge="YOUR DATA"
        icon={<ShieldCheck size={12} />}
        title="What EduAI knows"
        accent="about you"
        subtitle="See everything the mentor stores, change your preferences, export a copy, or delete it all."
      />

      <StatusMessage message={message} error={isError} />

      <section className="grid-3" style={{ gap: "1rem", marginBottom: "1.75rem" }} aria-label="Data summary">
        <div className="card" style={{ padding: "1.1rem 1.2rem" }}>
          <div style={{ color: "var(--fg-muted)", fontSize: "0.82rem" }}>Study days logged</div>
          <div className="font-serif" style={{ fontSize: "2rem" }}>{data?.study_days.length ?? "–"}</div>
        </div>
        <div className="card" style={{ padding: "1.1rem 1.2rem" }}>
          <div style={{ color: "var(--fg-muted)", fontSize: "0.82rem" }}>Goals · Reflections</div>
          <div className="font-serif" style={{ fontSize: "2rem" }}>
            {data ? `${data.goals.length} · ${data.reflections.length}` : "–"}
          </div>
        </div>
        <div className="card" style={{ padding: "1.1rem 1.2rem" }}>
          <div style={{ color: "var(--fg-muted)", fontSize: "0.82rem" }}>Exam plan</div>
          <div style={{ fontSize: "1rem", marginTop: "0.35rem" }}>
            {data?.exam_plan
              ? `${data.exam_plan.subject.replace(/_/g, " ")} · ${formatDate(data.exam_plan.exam_date)}`
              : "None set"}
          </div>
        </div>
      </section>

      <section className="card" style={{ padding: "1.25rem", marginBottom: "1.75rem" }} aria-label="Profile settings">
        <h2 className="font-serif" style={{ fontSize: "1.4rem", fontWeight: 400, marginBottom: "1rem" }}>Profile</h2>
        <form onSubmit={handleSaveProfile} style={{ display: "grid", gridTemplateColumns: "2fr 1fr auto", gap: "0.75rem", alignItems: "end" }}>
          <div>
            <label htmlFor="data-name" style={labelStyle}>Display name</label>
            <input id="data-name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={120} style={inputStyle} />
          </div>
          <div>
            <label htmlFor="data-minutes" style={labelStyle}>Study minutes per day (10–240)</label>
            <input id="data-minutes" type="number" min={10} max={240} value={dailyMinutes} onChange={(e) => setDailyMinutes(Number(e.target.value))} style={inputStyle} />
          </div>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            <Save size={14} /> Save
          </button>
        </form>
      </section>

      <section className="card" style={{ padding: "1.25rem", marginBottom: "1.75rem" }} aria-label="Skill mastery">
        <h2 className="font-serif" style={{ fontSize: "1.4rem", fontWeight: 400, marginBottom: "0.5rem" }}>Skill mastery</h2>
        <p style={{ color: "var(--fg-muted)", fontSize: "0.88rem", marginBottom: "1rem" }}>
          Estimated probability you have mastered each skill, from your practice attempts.
        </p>
        {masteryEntries.length === 0 && (
          <div style={{ color: "var(--fg-muted)" }}>No skill data yet. Practise a topic on the Learn page to start.</div>
        )}
        <div style={{ display: "grid", gap: "0.75rem" }}>
          {masteryEntries.map(([skill, value]) => (
            <div key={skill}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.88rem", marginBottom: "4px" }}>
                <span>Skill {skill}</span>
                <span style={{ color: "var(--fg-muted)" }}>{Math.round(value * 100)}%</span>
              </div>
              <ProgressBar percent={value * 100} label={`Mastery of skill ${skill}`} />
            </div>
          ))}
        </div>
      </section>

      <section className="card" style={{ padding: "1.25rem" }} aria-label="Export and delete">
        <h2 className="font-serif" style={{ fontSize: "1.4rem", fontWeight: 400, marginBottom: "1rem" }}>Your controls</h2>
        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
          <button type="button" className="btn" onClick={handleExport} disabled={!data || busy}>
            <Download size={14} /> Export as JSON
          </button>
          <button type="button" className="btn" onClick={handleDelete} disabled={busy} style={{ borderColor: "rgba(239,68,68,0.5)", color: "#fb7185" }}>
            <Trash2 size={14} /> Delete all my data
          </button>
        </div>
      </section>
    </div>
  );
}
