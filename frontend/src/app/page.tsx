"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CalendarDays, FileText, MessageCircle, PenTool, Search, Target } from "lucide-react";
import { useAuth } from "@/lib/useAuth";
import { HeroBoard } from "@/components/brand/HeroBoard";
import { TiltCard } from "@/components/brand/TiltCard";

const STARTERS = ["photosynthesis", "solve 2x + 3 = 11", "how does a binary search work?", "supply and demand"];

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

  return (
    <div className="home">
      <section className="home-hero home-hero-grid">
        <div className="home-hero-copy">
        <p className="home-eyebrow">{greeting()}{firstName ? `, ${firstName}` : ""}</p>
        <h1>What do you want to <span className="shimmer-text">learn</span> today?</h1>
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
        <div className="home-cards">
          {ACTIONS.map((a) => {
            const Icon = a.icon;
            return (
              <TiltCard key={a.href} href={a.href}>
                <span className="home-card-icon">
                  <Icon size={20} aria-hidden="true" />
                </span>
                <span className="home-card-title">{a.title}</span>
                <span className="home-card-text">{a.text}</span>
              </TiltCard>
            );
          })}
        </div>
      </section>

      <section className="home-section home-steps" aria-labelledby="home-how">
        <h2 id="home-how">How a lesson works</h2>
        <ol>
          <li>
            <strong>Ask</strong>
            <span>Type a topic, a problem, or upload your notes.</span>
          </li>
          <li>
            <strong>Watch</strong>
            <span>The teacher writes each step, and you can pause or skip ahead at any time.</span>
          </li>
          <li>
            <strong>Practise</strong>
            <span>Write on the board yourself, then ask a doubt if a step is unclear.</span>
          </li>
        </ol>
        <Link href="/goals" className="home-goal-link">
          <Target size={16} aria-hidden="true" /> Set a goal for this week
        </Link>
      </section>
    </div>
  );
}
