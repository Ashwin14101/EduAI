"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CalendarDays, FileText, MessageCircle, PenTool, Play, Search, Target } from "lucide-react";
import { useAuth } from "@/lib/useAuth";
import { HeroBoard } from "@/components/brand/HeroBoard";

// Showcase prompts: each one shows a different part of the board (algebra with a graph, a visual
// diagram, a derivation, a systems algorithm).
const STARTERS = [
  "Solve x² − 5x + 6 = 0 step by step with graph",
  "Explain scaled dot-product attention QKᵀ/√dₖ visually",
  "Derive gradient descent θ_{t+1} = θ_t − η∇J(θ) with intuition",
  "Explain Raft leader election & split-vote recovery",
];

// One-click live lecture when the student has not typed a topic.
const LECTURE_DEMO_TOPIC = "Gradient descent: from intuition to the update rule";

const ACTIONS = [
  {
    href: "/learn",
    title: "Learn a topic",
    text: "Ask anything. The teacher writes each step on the board and explains it.",
    icon: PenTool,
  },
  {
    href: "/materials",
    title: "Use my notes",
    text: "Upload a PDF or slides. Get a lesson from your own material, with page references.",
    icon: FileText,
  },
  {
    href: "/planner",
    title: "Plan for an exam",
    text: "Pick a subject and a date. You get a daily plan that adapts to what you know.",
    icon: CalendarDays,
  },
  {
    href: "/doubts",
    title: "Ask a doubt",
    text: "Stuck on one thing? Ask it and get a short, clear answer.",
    icon: MessageCircle,
  },
];

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export default function HomePage() {
  const router = useRouter();
  const { user } = useAuth();
  const [question, setQuestion] = useState("");
  const firstName = user ? (user.display_name || user.email.split("@")[0]).split(" ")[0] : "";

  const ask = (text: string) => {
    const clean = text.trim();
    if (clean.length < 2) return;
    router.push(`/learn?q=${encodeURIComponent(clean)}`);
  };

  // Opens the board and starts a hands-free lecture straight away.
  const startLecture = () => {
    const topic = question.trim().length >= 2 ? question.trim() : LECTURE_DEMO_TOPIC;
    router.push(`/learn?q=${encodeURIComponent(topic)}&mode=lecture`);
  };

  return (
    <div className="home">
      <section className="home-hero home-hero-grid">
        <div className="home-hero-copy">
        <p className="home-eyebrow">{greeting()}{firstName ? `, ${firstName}` : ""}</p>
        <h1>What do you want to learn today?</h1>
        <p className="home-lead">Ask a topic or a problem. Your AI teacher writes it out on the board, one step at a time.</p>

        <form
          className="home-ask"
          onSubmit={(e) => {
            e.preventDefault();
            ask(question);
          }}
        >
          <Search size={18} aria-hidden="true" />
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="e.g. photosynthesis, or solve 2x + 3 = 11"
            aria-label="What do you want to learn today?"
            maxLength={300}
          />
          <button type="submit" disabled={question.trim().length < 2}>
            Start <ArrowRight size={16} />
          </button>
        </form>

        <div className="home-cta-row">
          <button type="button" className="home-lecture-btn" onClick={startLecture}>
            <Play size={15} aria-hidden="true" /> Live lecture demo
          </button>
          <span className="home-cta-hint">One click. The teacher writes a full lesson on the board, hands-free.</span>
        </div>

        <div className="home-starters" aria-label="Ideas to start with">
          {STARTERS.map((s) => (
            <button key={s} type="button" onClick={() => ask(s)}>
              {s}
            </button>
          ))}
        </div>
        </div>
        <div className="home-hero-art">
          <HeroBoard />
        </div>
      </section>

      <section className="home-section" aria-labelledby="home-actions">
        <h2 id="home-actions">Where to start</h2>
        <ul className="home-list">
          {ACTIONS.map((a) => {
            const Icon = a.icon;
            return (
              <li key={a.href}>
                <Link href={a.href} className="home-row">
                  <span className="home-row-icon">
                    <Icon size={18} aria-hidden="true" />
                  </span>
                  <span className="home-row-body">
                    <span className="home-row-title">{a.title}</span>
                    <span className="home-row-text">{a.text}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="home-section home-how" aria-labelledby="home-how">
        <h2 id="home-how">How a lesson works</h2>
        <p>
          Type a topic or a problem. The teacher writes each step on the board and says what it means. You can pause,
          or skip ahead at any time. Then write the working yourself, and ask a doubt if a step is unclear.
        </p>
        <Link href="/goals" className="home-goal-link">
          Set a goal for this week
        </Link>
      </section>
    </div>
  );
}
