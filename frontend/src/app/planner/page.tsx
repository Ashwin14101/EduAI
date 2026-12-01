"use client";

import React, { useEffect, useState } from "react";
import { CalendarDays, Clock, Trash2, Target } from "lucide-react";
import { fetchRoadmaps } from "@/lib/api";
import {
  MentorPlan,
  clearMentorPlan,
  getMentorPlan,
  getMentorProfile,
  saveMentorPlan,
  saveMentorProfile,
} from "@/lib/mentorApi";
import { MentorHeader, StatusMessage, formatDate, inputStyle, labelStyle, pageStyle } from "@/components/mentor/MentorUi";

function tomorrowIso(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function PlannerPage() {
  const [subjects, setSubjects] = useState<{ key: string; label: string }[]>([]);
  const [subject, setSubject] = useState("");
  const [examDate, setExamDate] = useState("");
  const [dailyMinutes, setDailyMinutes] = useState(45);
  const [displayName, setDisplayName] = useState("");
  const [plan, setPlan] = useState<MentorPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);

  const report = (text: string, error = false) => {
    setMessage(text);
    setIsError(error);
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [roadmaps, profile, current] = await Promise.all([fetchRoadmaps(), getMentorProfile(), getMentorPlan()]);
        if (cancelled) return;
        const list = Object.entries(roadmaps.roadmaps).map(([key, rm]) => ({
          key,
          label: (rm as { title?: string }).title || key.replace(/_/g, " "),
        }));
        setSubjects(list);
        setDailyMinutes(profile.daily_minutes);
        setDisplayName(profile.display_name);
        setPlan(current);
        setSubject(current.exam?.subject ?? list[0]?.key ?? "");
        setExamDate(current.exam?.exam_date ?? "");
      } catch {
        if (!cancelled) report("Could not load your planner. Check that the backend is running.", true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleBuild = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject || !examDate || busy) return;
    setBusy(true);
    report("");
    try {
      await saveMentorProfile({ display_name: displayName, daily_minutes: dailyMinutes });
      const built = await saveMentorPlan({ subject, exam_date: examDate });
      setPlan(built);
      report(`Plan built: ${built.days.length} study days before your exam.`);
    } catch (err: unknown) {
      report(err instanceof Error ? err.message : "Could not build the plan.", true);
    } finally {
      setBusy(false);
    }
  };

  const handleClear = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await clearMentorPlan();
      setPlan({ exam: null, days: [], message: "Set an exam date to build your study plan." });
      setExamDate("");
      report("Exam plan cleared.");
    } catch (err: unknown) {
      report(err instanceof Error ? err.message : "Could not clear the plan.", true);
    } finally {
      setBusy(false);
    }
  };

  const days = plan?.days ?? [];

  return (
    <div className="container" style={pageStyle}>
      <MentorHeader
        badge="STUDY PLANNER"
        icon={<CalendarDays size={12} />}
        title="Plan to your"
        accent="exam date"
        subtitle="Choose a subject and an exam date. Each day focuses on the topics you need most, and the plan updates as your mastery changes."
      />

      <form onSubmit={handleBuild} className="card" style={{ padding: "1.25rem", marginBottom: "1.75rem" }}>
        <div className="grid-3" style={{ gap: "1rem", alignItems: "end" }}>
          <div>
            <label htmlFor="planner-subject" style={labelStyle}>Subject</label>
            <select id="planner-subject" value={subject} onChange={(e) => setSubject(e.target.value)} style={inputStyle}>
              {subjects.length === 0 && <option value="">Loading subjects…</option>}
              {subjects.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="planner-date" style={labelStyle}>Exam date</label>
            <input
              id="planner-date"
              type="date"
              min={tomorrowIso()}
              value={examDate}
              onChange={(e) => setExamDate(e.target.value)}
              style={inputStyle}
            />
          </div>
          <div>
            <label htmlFor="planner-minutes" style={labelStyle}>Study minutes per day (10–240)</label>
            <input
              id="planner-minutes"
              type="number"
              min={10}
              max={240}
              value={dailyMinutes}
              onChange={(e) => setDailyMinutes(Number(e.target.value))}
              style={inputStyle}
            />
          </div>
        </div>
        <div style={{ display: "flex", gap: "10px", marginTop: "1rem", flexWrap: "wrap" }}>
          <button type="submit" className="btn btn-primary" disabled={busy || !subject || !examDate}>
            <Target size={14} /> {busy ? "Working…" : "Build my plan"}
          </button>
          {plan?.exam && (
            <button type="button" className="btn" onClick={handleClear} disabled={busy}>
              <Trash2 size={14} /> Clear plan
            </button>
          )}
        </div>
      </form>

      <StatusMessage message={message} error={isError} />

      {plan?.exam && (
        <p style={{ color: "var(--fg-muted)", marginBottom: "1.25rem", fontSize: "0.95rem" }}>
          {plan.exam.days_left > 0
            ? `${plan.exam.days_left} days until your ${plan.exam.subject.replace(/_/g, " ")} exam on ${formatDate(plan.exam.exam_date)}.`
            : "Your exam date has passed."}
        </p>
      )}

      {days.length === 0 && plan?.message && (
        <div className="card" style={{ padding: "1.25rem", color: "var(--fg-muted)" }}>
          {plan.message}
        </div>
      )}

      <div className="grid-3" style={{ gap: "1rem" }}>
        {days.map((day) => (
          <article key={day.date} className="card" style={{ padding: "1.1rem 1.2rem" }}>
            <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem" }}>
              <strong style={{ fontSize: "0.95rem" }}>{formatDate(day.date)}</strong>
              <span className="badge badge-teal">
                <Clock size={11} /> {day.total_minutes} min
              </span>
            </header>
            <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: "0.6rem" }}>
              {day.focus.map((item) => (
                <li key={item.skill_id} style={{ fontSize: "0.9rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: "8px" }}>
                    <span>{item.name}</span>
                    <span style={{ color: "var(--fg-muted)" }}>{item.minutes} min</span>
                  </div>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </div>
  );
}
