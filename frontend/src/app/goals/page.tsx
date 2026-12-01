"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Flame, Plus, Target, Trash2 } from "lucide-react";
import {
  MentorGoal,
  StreakInfo,
  checkInToday,
  createGoal,
  deleteGoal,
  getStreak,
  listGoals,
  setGoalProgress,
} from "@/lib/mentorApi";
import {
  MentorHeader,
  ProgressBar,
  StatusMessage,
  inputStyle,
  labelStyle,
  pageStyle,
} from "@/components/mentor/MentorUi";

export default function GoalsPage() {
  const [streak, setStreak] = useState<StreakInfo | null>(null);
  const [goals, setGoals] = useState<MentorGoal[]>([]);
  const [title, setTitle] = useState("");
  const [unit, setUnit] = useState("topics");
  const [target, setTarget] = useState(5);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);

  const report = (text: string, error = false) => {
    setMessage(text);
    setIsError(error);
  };

  const refresh = async () => {
    const [s, g] = await Promise.all([getStreak(), listGoals()]);
    setStreak(s);
    setGoals(g.goals);
  };

  useEffect(() => {
    refresh().catch(() => report("Could not load your streak and goals. Check that the backend is running.", true));
  }, []);

  const withBusy = async (fn: () => Promise<void>, failText: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch (err: unknown) {
      report(err instanceof Error ? err.message : failText, true);
    } finally {
      setBusy(false);
    }
  };

  const handleCheckIn = () =>
    withBusy(async () => {
      const updated = await checkInToday();
      setStreak(updated);
      report(`Logged today. Current streak: ${updated.current_streak} day${updated.current_streak === 1 ? "" : "s"}.`);
    }, "Could not log today.");

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    return withBusy(async () => {
      await createGoal({ title: title.trim(), unit: unit.trim() || "topics", target });
      setTitle("");
      await refresh();
      report("Goal added.");
    }, "Could not add the goal.");
  };

  const handleAdvance = (goal: MentorGoal) =>
    withBusy(async () => {
      const updated = await setGoalProgress(goal.id, Math.min(goal.progress + 1, goal.target));
      setGoals((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
      if (updated.completed) report(`Goal complete: ${updated.title}.`);
    }, "Could not update the goal.");

  const handleDelete = (goal: MentorGoal) =>
    withBusy(async () => {
      await deleteGoal(goal.id);
      setGoals((prev) => prev.filter((g) => g.id !== goal.id));
      report("Goal removed.");
    }, "Could not remove the goal.");

  return (
    <div className="container" style={pageStyle}>
      <MentorHeader
        badge="STREAKS & GOALS"
        icon={<Flame size={12} />}
        title="Keep the"
        accent="streak going"
        subtitle="Log a study day, then set goals with a number you can count. Progress updates the moment you move it."
      />

      <StatusMessage message={message} error={isError} />

      <section className="grid-3" style={{ gap: "1rem", marginBottom: "1.75rem" }} aria-label="Streak summary">
        <div className="card" style={{ padding: "1.25rem" }}>
          <div style={{ color: "var(--fg-muted)", fontSize: "0.82rem" }}>Current streak</div>
          <div className="font-serif" style={{ fontSize: "2.6rem", lineHeight: 1.1 }}>
            <Flame size={28} color="#ffb700" style={{ verticalAlign: "middle", marginRight: "8px" }} />
            {streak?.current_streak ?? "–"} <span style={{ fontSize: "1rem", color: "var(--fg-muted)" }}>{streak?.current_streak === 1 ? "day" : "days"}</span>
          </div>
        </div>
        <div className="card" style={{ padding: "1.25rem" }}>
          <div style={{ color: "var(--fg-muted)", fontSize: "0.82rem" }}>Longest streak</div>
          <div className="font-serif" style={{ fontSize: "2.6rem", lineHeight: 1.1 }}>
            {streak?.longest_streak ?? "–"} <span style={{ fontSize: "1rem", color: "var(--fg-muted)" }}>{streak?.longest_streak === 1 ? "day" : "days"}</span>
          </div>
        </div>
        <div className="card" style={{ padding: "1.25rem", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: "0.75rem" }}>
          <div style={{ color: "var(--fg-muted)", fontSize: "0.82rem" }}>
            {streak?.studied_today ? "Today is logged." : "You have not logged today yet."}
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleCheckIn}
            disabled={busy || streak?.studied_today === true}
          >
            <CheckCircle2 size={14} /> {streak?.studied_today ? "Logged today" : "Log today's study"}
          </button>
        </div>
      </section>

      <section className="card" style={{ padding: "1.25rem", marginBottom: "2rem" }} aria-label="Last 30 days">
        <div style={{ color: "var(--fg-muted)", fontSize: "0.82rem", marginBottom: "0.75rem" }}>
          Last 30 days · {streak?.total_study_days ?? 0} study days in total
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(30, 1fr)", gap: "5px" }}>
          {(streak?.last_30_days ?? []).map((day) => (
            <div
              key={day.date}
              title={`${day.date}: ${day.studied ? "studied" : "no study"}`}
              style={{
                height: "22px",
                borderRadius: "5px",
                background: day.studied ? "var(--teal)" : "rgba(255,255,255,0.07)",
              }}
            />
          ))}
        </div>
      </section>

      <section aria-label="Goals">
        <h2 className="font-serif" style={{ fontSize: "1.6rem", fontWeight: 400, marginBottom: "1rem" }}>
          <Target size={20} style={{ verticalAlign: "middle", marginRight: "8px" }} /> Your goals
        </h2>

        <form onSubmit={handleCreate} className="card" style={{ padding: "1.1rem 1.25rem", marginBottom: "1.25rem" }}>
          <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr auto", gap: "0.75rem", alignItems: "end" }}>
            <div>
              <label htmlFor="goal-title" style={labelStyle}>Goal</label>
              <input id="goal-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Finish chapter 3 exercises" maxLength={200} style={inputStyle} />
            </div>
            <div>
              <label htmlFor="goal-unit" style={labelStyle}>Unit</label>
              <input id="goal-unit" value={unit} onChange={(e) => setUnit(e.target.value)} maxLength={40} style={inputStyle} />
            </div>
            <div>
              <label htmlFor="goal-target" style={labelStyle}>Target</label>
              <input id="goal-target" type="number" min={1} max={10000} value={target} onChange={(e) => setTarget(Number(e.target.value))} style={inputStyle} />
            </div>
            <button type="submit" className="btn btn-primary" disabled={busy || !title.trim()}>
              <Plus size={14} /> Add goal
            </button>
          </div>
        </form>

        {goals.length === 0 && (
          <div className="card" style={{ padding: "1.25rem", color: "var(--fg-muted)" }}>
            No goals yet. Add one above, for example “Solve 10 practice problems”.
          </div>
        )}

        <div style={{ display: "grid", gap: "0.85rem" }}>
          {goals.map((goal) => (
            <article key={goal.id} className="card" style={{ padding: "1.1rem 1.25rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem", marginBottom: "0.7rem" }}>
                <div>
                  <strong>{goal.title}</strong>
                  <div style={{ color: "var(--fg-muted)", fontSize: "0.84rem" }}>
                    {goal.progress} / {goal.target} {goal.unit} · {goal.percent}%
                    {goal.completed && <span style={{ color: "var(--teal)", marginLeft: "8px" }}>Completed</span>}
                  </div>
                </div>
                <div style={{ display: "flex", gap: "8px" }}>
                  <button type="button" className="btn" onClick={() => handleAdvance(goal)} disabled={busy || goal.completed} aria-label={`Add one ${goal.unit} to ${goal.title}`}>
                    +1
                  </button>
                  <button type="button" className="btn" onClick={() => handleDelete(goal)} disabled={busy} aria-label={`Delete goal ${goal.title}`}>
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
              <ProgressBar percent={goal.percent} label={`${goal.title} progress`} />
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
