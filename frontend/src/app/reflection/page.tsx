"use client";

import React, { useEffect, useState } from "react";
import { NotebookPen, Send } from "lucide-react";
import { MentorReflection, ReflectionResult, listReflections, submitReflection } from "@/lib/mentorApi";
import {
  MentorHeader,
  StatusMessage,
  formatDate,
  inputStyle,
  labelStyle,
  pageStyle,
} from "@/components/mentor/MentorUi";

type RatingKey = "understanding" | "workload" | "confidence";

const QUESTIONS: { key: RatingKey; prompt: string; low: string; high: string }[] = [
  { key: "understanding", prompt: "How well did you understand this week's topics?", low: "Not at all", high: "Very well" },
  { key: "workload", prompt: "How heavy did the workload feel?", low: "Too light", high: "Too heavy" },
  { key: "confidence", prompt: "How confident are you going into next week?", low: "Not confident", high: "Very confident" },
];

export default function ReflectionPage() {
  const [ratings, setRatings] = useState<Record<RatingKey, number | null>>({
    understanding: null,
    workload: null,
    confidence: null,
  });
  const [note, setNote] = useState("");
  const [result, setResult] = useState<ReflectionResult | null>(null);
  const [history, setHistory] = useState<MentorReflection[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);

  const report = (text: string, error = false) => {
    setMessage(text);
    setIsError(error);
  };

  useEffect(() => {
    listReflections()
      .then((data) => {
        setHistory(data.reflections);
        const current = data.reflections[0];
        if (current) {
          setRatings({ understanding: current.understanding, workload: current.workload, confidence: current.confidence });
          setNote(current.note);
        }
      })
      .catch(() => report("Could not load past reflections. Check that the backend is running.", true));
  }, []);

  const complete = QUESTIONS.every((q) => ratings[q.key] !== null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!complete || busy) return;
    setBusy(true);
    report("");
    try {
      const res = await submitReflection({
        understanding: ratings.understanding as number,
        workload: ratings.workload as number,
        confidence: ratings.confidence as number,
        note,
      });
      setResult(res);
      const refreshed = await listReflections();
      setHistory(refreshed.reflections);
      report("Reflection saved. Your plan has been adjusted.");
    } catch (err: unknown) {
      report(err instanceof Error ? err.message : "Could not save your reflection.", true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="container" style={pageStyle}>
      <MentorHeader
        badge="WEEKLY REFLECTION"
        icon={<NotebookPen size={12} />}
        title="Check in with"
        accent="your week"
        subtitle="Three quick ratings tell your mentor what to change. Your daily study time adjusts for next week."
      />

      <form onSubmit={handleSubmit} className="card" style={{ padding: "1.5rem", marginBottom: "1.75rem" }}>
        {QUESTIONS.map((q) => (
          <fieldset key={q.key} style={{ border: "none", padding: 0, margin: "0 0 1.25rem" }}>
            <legend style={{ fontWeight: 600, marginBottom: "0.6rem", fontSize: "0.98rem" }}>{q.prompt}</legend>
            <div role="radiogroup" aria-label={q.prompt} style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              {[1, 2, 3, 4, 5].map((value) => {
                const selected = ratings[q.key] === value;
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setRatings((prev) => ({ ...prev, [q.key]: value }))}
                    className={selected ? "btn btn-primary" : "btn"}
                    style={{ minWidth: "52px" }}
                  >
                    {value}
                  </button>
                );
              })}
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78rem", color: "var(--fg-dim)", marginTop: "6px", maxWidth: "340px" }}>
              <span>{q.low}</span>
              <span>{q.high}</span>
            </div>
          </fieldset>
        ))}

        <div style={{ marginBottom: "1.25rem" }}>
          <label htmlFor="reflection-note" style={labelStyle}>Anything you want your mentor to know? (optional)</label>
          <textarea
            id="reflection-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={1000}
            rows={3}
            style={{ ...inputStyle, resize: "vertical" }}
          />
        </div>

        <button type="submit" className="btn btn-primary" disabled={!complete || busy}>
          <Send size={14} /> {busy ? "Saving…" : "Save reflection and adapt my plan"}
        </button>
      </form>

      <StatusMessage message={message} error={isError} />

      {result && (
        <section className="card" style={{ padding: "1.25rem", marginBottom: "1.75rem", borderColor: "rgba(0,212,184,0.35)" }} aria-label="Plan adjustment">
          <div style={{ color: "var(--fg-muted)", fontSize: "0.82rem", marginBottom: "0.4rem" }}>Next week&apos;s study time</div>
          <div className="font-serif" style={{ fontSize: "1.8rem", marginBottom: "0.5rem" }}>
            {result.daily_minutes_before} → {result.daily_minutes_after} min per day
          </div>
          <p style={{ color: "var(--fg)", lineHeight: 1.6 }}>{result.advice}</p>
        </section>
      )}

      <section aria-label="Past reflections">
        <h2 className="font-serif" style={{ fontSize: "1.6rem", fontWeight: 400, marginBottom: "1rem" }}>Past weeks</h2>
        {history.length === 0 && (
          <div className="card" style={{ padding: "1.25rem", color: "var(--fg-muted)" }}>
            No reflections yet. Your first one will appear here.
          </div>
        )}
        <div style={{ display: "grid", gap: "0.85rem" }}>
          {history.map((r) => (
            <article key={r.id} className="card" style={{ padding: "1.1rem 1.25rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: "1rem", flexWrap: "wrap", marginBottom: "0.4rem" }}>
                <strong>Week of {formatDate(r.week_start)}</strong>
                <span style={{ color: "var(--fg-muted)", fontSize: "0.84rem" }}>
                  Understanding {r.understanding} · Workload {r.workload} · Confidence {r.confidence}
                </span>
              </div>
              {r.note && <p style={{ color: "var(--fg-muted)", fontSize: "0.92rem", marginBottom: "0.4rem" }}>“{r.note}”</p>}
              <p style={{ fontSize: "0.92rem" }}>{r.advice}</p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
