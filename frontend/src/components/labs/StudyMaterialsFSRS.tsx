"use client";

import React, { useEffect, useState } from "react";
import { Brain, Sparkles, RotateCw, BookMarked, Download, CheckCircle2 } from "lucide-react";
import katex from "katex";
import "katex/dist/katex.min.css";
import {
  compileStudyGuideApi,
  FlashcardItem,
  generateFlashcardsApi,
  listFlashcardsApi,
  PackSummary,
  reviewFlashcardApi,
} from "@/lib/api";

export interface StudyMaterialsFSRSProps {
  packs: PackSummary[];
  selectedPackId: string;
}

export function StudyMaterialsFSRS({ packs, selectedPackId }: StudyMaterialsFSRSProps) {
  const [topicInput, setTopicInput] = useState("");
  const [packId, setPackId] = useState(selectedPackId);
  const [cards, setCards] = useState<FlashcardItem[]>([]);
  const [activeCardIdx, setActiveCardIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [guide, setGuide] = useState<{
    title: string;
    executive_summary: string;
    glossary: Array<{ term: string; meaning: string }>;
    common_pitfalls: string[];
    self_check_questions: string[];
  } | null>(null);

  useEffect(() => {
    setPackId(selectedPackId);
  }, [selectedPackId]);

  useEffect(() => {
    listFlashcardsApi()
      .then((res) => setCards(res.cards || []))
      .catch(() => {});
  }, []);

  const resolvedTopic = () => {
    if (topicInput.trim()) return topicInput.trim();
    const match = packs.find((p) => p.pack_id === packId);
    return match ? match.title : "Core Concepts";
  };

  const handleGenerateFlashcards = async () => {
    setIsBusy(true);
    try {
      const res = await generateFlashcardsApi({
        topic: resolvedTopic(),
        pack_id: packId || null,
        count: 6,
      });
      setCards((prev) => [...res.cards, ...prev]);
      setActiveCardIdx(0);
      setFlipped(false);
      setShowHint(false);
    } finally {
      setIsBusy(false);
    }
  };

  const handleRateCard = async (rating: 1 | 2 | 3 | 4) => {
    const card = cards[activeCardIdx];
    if (!card) return;
    try {
      const res = await reviewFlashcardApi(card.card_id, rating);
      setCards((prev) => prev.map((c) => (c.card_id === card.card_id ? res.card : c)));
    } catch {
      // Ignore network hiccup
    }
    setFlipped(false);
    setShowHint(false);
    if (activeCardIdx + 1 < cards.length) {
      setActiveCardIdx((i) => i + 1);
    } else {
      setActiveCardIdx(0);
    }
  };

  const handleCompileGuide = async () => {
    setIsBusy(true);
    try {
      const res = await compileStudyGuideApi({
        topic: resolvedTopic(),
        pack_id: packId || null,
      });
      setGuide(res);
    } finally {
      setIsBusy(false);
    }
  };

  const downloadGuideMarkdown = () => {
    if (!guide) return;
    const md = [
      `# ${guide.title}`,
      "",
      guide.executive_summary,
      "",
      "## What is What (Glossary)",
      ...guide.glossary.map((g) => `- **${g.term}**: ${g.meaning}`),
      "",
      "## Common Pitfalls",
      ...guide.common_pitfalls.map((p) => `- ${p}`),
      "",
      "## Self-Check Questions",
      ...guide.self_check_questions.map((q, i) => `${i + 1}. ${q}`),
    ].join("\n");
    const blob = new Blob([md], { type: "text/markdown" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${guide.title.toLowerCase().replace(/[^a-z0-9]+/g, "_")}.md`;
    a.click();
  };

  const currentCard = cards[activeCardIdx];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      {/* FSRS Flashcard & Study Guide Controls */}
      <section className="card" style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <Brain size={19} color="#ffb700" />
              <h2 className="font-serif" style={{ fontSize: "1.45rem", fontWeight: 400 }}>
                Smart Flashcards &amp; Study Guide
              </h2>
            </div>
            <span className="badge badge-teal">{cards.length} Cards</span>
        </div>

        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
          <input
            value={topicInput}
            onChange={(e) => setTopicInput(e.target.value)}
            placeholder="Topic for flashcards / study guide (or leave blank to use selected notes)…"
            style={{
              flex: 1,
              minWidth: "230px",
              padding: "10px 14px",
              background: "#090a0e",
              border: "1px solid var(--border-strong)",
              borderRadius: "10px",
              color: "var(--fg)",
              fontSize: "0.9rem",
            }}
          />
          {packs.length > 0 && (
            <select
              value={packId}
              onChange={(e) => setPackId(e.target.value)}
              style={{
                padding: "10px 12px",
                background: "#090a0e",
                border: "1px solid var(--border-strong)",
                borderRadius: "10px",
                color: "var(--fg)",
                fontSize: "0.84rem",
              }}
            >
              <option value="">Any Topic (No PDF)</option>
              {packs.map((p) => (
                <option key={p.pack_id} value={p.pack_id}>
                  From PDF: {p.title}
                </option>
              ))}
            </select>
          )}
          <button type="button" onClick={handleGenerateFlashcards} disabled={isBusy} className="btn btn-primary" style={{ borderRadius: "10px" }}>
            <Sparkles size={14} /> {isBusy ? "Building…" : "Generate FSRS Cards"}
          </button>
          <button type="button" onClick={handleCompileGuide} disabled={isBusy} className="btn btn-teal" style={{ borderRadius: "10px" }}>
            <BookMarked size={14} /> Generate Study Guide
          </button>
        </div>

        {/* Active FSRS Review Deck */}
        {currentCard && (
          <div style={{ padding: "1.25rem", borderRadius: "14px", border: "1px solid rgba(255,183,0,0.28)", background: "rgba(9,11,16,0.9)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.9rem", fontSize: "0.78rem", color: "var(--fg-muted)" }}>
              <span>
                Card {activeCardIdx + 1} / {cards.length} · Topic: <strong style={{ color: "#ffb700" }}>{currentCard.topic}</strong>
              </span>
              <span>
                Stability: {(currentCard.stability ?? 2.5).toFixed(2)}d · Reps: {currentCard.reps ?? 0}
                {currentCard.next_interval_hours !== undefined && ` · Next: ${currentCard.next_interval_hours}h`}
              </span>
            </div>

            <div style={{ fontSize: "1.08rem", fontWeight: 600, lineHeight: 1.55, marginBottom: "0.9rem" }}>{currentCard.front}</div>

            {currentCard.hint && showHint && !flipped && (
              <div style={{ padding: "8px 12px", borderRadius: "8px", background: "rgba(255,183,0,0.08)", color: "#ffb700", fontSize: "0.82rem", marginBottom: "0.8rem" }}>
                Hint: {currentCard.hint}
              </div>
            )}

            {flipped ? (
              <div style={{ borderTop: "1px solid var(--border)", paddingTop: "0.9rem", display: "flex", flexDirection: "column", gap: "10px" }}>
                <p style={{ fontSize: "0.92rem", color: "#e2e8f0", lineHeight: 1.6 }}>{currentCard.back}</p>
                {currentCard.formula_latex && (
                  <div
                    dangerouslySetInnerHTML={{
                      __html: katex.renderToString(currentCard.formula_latex, { throwOnError: false }),
                    }}
                    style={{ fontSize: "1rem" }}
                  />
                )}
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "4px" }}>
                  <button type="button" onClick={() => handleRateCard(1)} className="btn" style={{ borderColor: "#ef4444", color: "#ef4444", padding: "6px 14px", fontSize: "0.8rem" }}>
                    Again
                  </button>
                  <button type="button" onClick={() => handleRateCard(2)} className="btn" style={{ borderColor: "#ffb700", color: "#ffb700", padding: "6px 14px", fontSize: "0.8rem" }}>
                    Hard
                  </button>
                  <button type="button" onClick={() => handleRateCard(3)} className="btn btn-teal" style={{ padding: "6px 14px", fontSize: "0.8rem" }}>
                    Good
                  </button>
                  <button type="button" onClick={() => handleRateCard(4)} className="btn btn-primary" style={{ padding: "6px 14px", fontSize: "0.8rem" }}>
                    Easy
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ display: "flex", gap: "8px" }}>
                <button type="button" onClick={() => setFlipped(true)} className="btn btn-primary" style={{ padding: "7px 16px", fontSize: "0.82rem" }}>
                  <RotateCw size={13} /> Reveal Answer
                </button>
                {currentCard.hint && (
                  <button type="button" onClick={() => setShowHint(true)} className="btn" style={{ padding: "7px 14px", fontSize: "0.82rem" }}>
                    Show Hint
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Study Guide & Glossary Output */}
        {guide && (
          <div style={{ padding: "1.25rem", borderRadius: "14px", border: "1px solid rgba(0,212,184,0.35)", background: "rgba(0,212,184,0.04)", display: "flex", flexDirection: "column", gap: "12px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
              <h3 className="font-serif" style={{ fontSize: "1.45rem", fontWeight: 400 }}>{guide.title}</h3>
              <button type="button" onClick={downloadGuideMarkdown} className="btn" style={{ padding: "6px 12px", fontSize: "0.78rem" }}>
                <Download size={13} /> Export .md
              </button>
            </div>
            <p style={{ fontSize: "0.9rem", color: "#e2e8f0", lineHeight: 1.6 }}>{guide.executive_summary}</p>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "10px" }}>
              {guide.glossary.map((g, i) => (
                <div key={i} style={{ padding: "10px 12px", borderRadius: "10px", background: "rgba(9,11,16,0.8)", border: "1px solid var(--border)" }}>
                  <div style={{ fontSize: "0.84rem", fontWeight: 600, color: "#ffb700" }}>{g.term}</div>
                  <div style={{ fontSize: "0.8rem", color: "var(--fg-muted)", marginTop: "3px", lineHeight: 1.45 }}>{g.meaning}</div>
                </div>
              ))}
            </div>
            {guide.common_pitfalls.length > 0 && (
              <div style={{ fontSize: "0.82rem", color: "var(--fg-muted)" }}>
                <strong style={{ color: "#00d4b8" }}>Watch out for:</strong> {guide.common_pitfalls.join(" · ")}
              </div>
            )}
            <div style={{ fontSize: "0.76rem", color: "#00d4b8" }}>
              <CheckCircle2 size={12} style={{ verticalAlign: "middle", marginRight: "4px" }} /> Ready for FSRS revision or export.
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
