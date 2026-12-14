"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { BookOpen, MessageCircleQuestion, Send, Sparkles } from "lucide-react";
import { ChatAnswer, ChatMaterial, askMaterials, listChatMaterials } from "@/lib/chatApi";
import { MentorHeader, StatusMessage, labelStyle, pageStyle } from "@/components/mentor/MentorUi";
import styles from "./doubts.module.css";

type Turn =
  | { role: "user"; text: string }
  | { role: "assistant"; result: ChatAnswer };

const MODE_BADGE: Record<ChatAnswer["mode"], { label: string; className: string }> = {
  llm: { label: "AI answer from your materials", className: "badge badge-teal" },
  passages: { label: "Matching passages (AI offline)", className: "badge badge-amber" },
  no_match: { label: "Not in your selected materials", className: "badge" },
};

export default function DoubtsPage() {
  const [materials, setMaterials] = useState<ChatMaterial[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);
  const threadRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    listChatMaterials()
      // A material with no indexed passages cannot answer anything, so it is not offered.
      .then((data) => setMaterials(data.materials.filter((m) => m.total_chunks > 0)))
      .catch(() => {
        setIsError(true);
        setMessage("Could not load your materials. Check that the backend is running.");
      });
  }, []);

  useEffect(() => {
    threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight, behavior: "smooth" });
  }, [turns, busy]);

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = question.trim();
    if (!text || busy || selected.size === 0) return;
    setBusy(true);
    setMessage("");
    setIsError(false);
    setTurns((prev) => [...prev, { role: "user", text }]);
    setQuestion("");
    try {
      const result = await askMaterials({ material_ids: Array.from(selected), question: text });
      setTurns((prev) => [...prev, { role: "assistant", result }]);
    } catch (err: unknown) {
      setIsError(true);
      setMessage(err instanceof Error ? err.message : "Could not get an answer.");
    } finally {
      setBusy(false);
    }
  };

  const hasSelection = selected.size > 0;

  return (
    <div className="container" style={pageStyle}>
      <MentorHeader
        badge="ASK YOUR DOUBTS"
        icon={<MessageCircleQuestion size={12} />}
        title="Ask about"
        accent="your own notes"
        subtitle="Pick the materials you want to use, then ask a question. Answers come only from those materials, with page references."
      />

      <div className={styles.layout}>
        <aside className="card" style={{ padding: "1.1rem" }} aria-label="Choose materials">
          <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "0.75rem" }}>
            <BookOpen size={16} color="#00d4b8" />
            <strong>Your materials</strong>
          </div>
          {materials.length === 0 && (
            <p style={{ color: "var(--fg-muted)", fontSize: "0.88rem", marginBottom: "0.75rem" }}>
              No materials yet. Upload notes first.
            </p>
          )}
          <div style={{ display: "grid", gap: "8px" }}>
            {materials.map((m) => (
              <label
                key={m.material_id}
                style={{
                  display: "flex",
                  gap: "10px",
                  alignItems: "flex-start",
                  padding: "10px 12px",
                  borderRadius: "10px",
                  border: `1px solid ${selected.has(m.material_id) ? "rgba(0,212,184,0.45)" : "var(--border)"}`,
                  background: selected.has(m.material_id) ? "var(--teal-soft)" : "transparent",
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={selected.has(m.material_id)}
                  onChange={() => toggle(m.material_id)}
                  style={{ marginTop: "4px" }}
                />
                <span>
                  <span style={{ display: "block", fontSize: "0.9rem", fontWeight: 600 }}>{m.title}</span>
                  <span style={{ display: "block", fontSize: "0.78rem", color: "var(--fg-muted)" }}>
                    {m.subject} · {m.total_chunks} passages
                  </span>
                </span>
              </label>
            ))}
          </div>
          <Link href="/materials" style={{ display: "inline-block", marginTop: "0.9rem", fontSize: "0.86rem", color: "var(--teal)" }}>
            + Add notes or a dataset
          </Link>
          <div style={{ marginTop: "0.9rem", fontSize: "0.8rem", color: "var(--fg-dim)" }}>
            {selected.size} selected. Questions are answered only from the selected materials.
          </div>
        </aside>

        <section className="card" style={{ padding: "1.1rem", display: "flex", flexDirection: "column", minHeight: "540px" }} aria-label="Chat">
          <div
            ref={threadRef}
            role="log"
            aria-live="polite"
            style={{ flex: 1, overflowY: "auto", maxHeight: "60vh", display: "grid", gap: "0.9rem", paddingRight: "4px" }}
          >
            {turns.length === 0 && (
              <div style={{ color: "var(--fg-muted)", padding: "2rem 0.5rem", textAlign: "center" }}>
                <Sparkles size={22} color="#ffb700" style={{ marginBottom: "0.5rem" }} />
                <div>{hasSelection ? "Ask a question about the selected materials." : "Select at least one material to start."}</div>
              </div>
            )}
            {turns.map((turn, i) =>
              turn.role === "user" ? (
                <div key={i} style={{ justifySelf: "end", maxWidth: "80%", background: "var(--accent-soft)", border: "1px solid rgba(245,158,11,0.3)", borderRadius: "14px 14px 4px 14px", padding: "10px 14px" }}>
                  {turn.text}
                </div>
              ) : (
                <div key={i} style={{ justifySelf: "start", maxWidth: "92%", background: "var(--surface-solid)", border: "1px solid var(--border)", borderRadius: "14px 14px 14px 4px", padding: "12px 14px" }}>
                  <span className={MODE_BADGE[turn.result.mode].className} style={{ marginBottom: "0.6rem" }}>
                    {MODE_BADGE[turn.result.mode].label}
                  </span>
                  <p style={{ whiteSpace: "pre-wrap", lineHeight: 1.65, fontSize: "0.95rem" }}>{turn.result.answer}</p>
                  {turn.result.citations.length > 0 && (
                    <div style={{ marginTop: "0.8rem", display: "grid", gap: "8px" }}>
                      {turn.result.citations.map((c) => (
                        <div key={c.chunk_id} style={{ borderTop: "1px solid var(--border)", paddingTop: "8px", fontSize: "0.84rem" }}>
                          <strong>{c.material_title}</strong>
                          <span style={{ color: "var(--fg-muted)" }}> · page {c.page} · {c.heading}</span>
                          <div style={{ color: "var(--fg-muted)", marginTop: "2px" }}>{c.snippet}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )
            )}
            {busy && <div style={{ color: "var(--fg-muted)", fontSize: "0.88rem" }}>Searching your materials…</div>}
          </div>

          <StatusMessage message={message} error={isError} />

          <form onSubmit={handleAsk} style={{ display: "flex", gap: "10px", marginTop: "0.9rem" }}>
            <label htmlFor="doubt-input" style={{ ...labelStyle, position: "absolute", left: "-9999px" }}>Your question</label>
            <input
              id="doubt-input"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              maxLength={1000}
              disabled={!hasSelection || busy}
              placeholder={hasSelection ? "Ask about your selected materials…" : "Select materials on the left first"}
              style={{ flex: 1, background: "#090a0e", border: "1px solid var(--border-strong)", borderRadius: "10px", padding: "10px 14px", color: "var(--fg)", fontSize: "0.95rem", outline: "none" }}
            />
            <button type="submit" className="btn btn-primary" disabled={!hasSelection || busy || question.trim().length < 3}>
              <Send size={14} /> Ask
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
