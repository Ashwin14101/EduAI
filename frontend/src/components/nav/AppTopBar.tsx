"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogIn, LogOut, Search } from "lucide-react";
import { fetchHealth } from "@/lib/api";
import { useAuth } from "@/lib/useAuth";
import { activeHref, NAV_GROUPS } from "@/components/nav/Navbar";

/** Desktop top bar: where you are, a quick question box, AI status, and the account. */
export function AppTopBar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, signOut } = useAuth();
  const [question, setQuestion] = useState("");
  const [online, setOnline] = useState(false);

  useEffect(() => {
    fetchHealth()
      .then(() => setOnline(true))
      .catch(() => setOnline(false));
  }, []);

  const current = pathname === "/" ? "Home" : NAV_GROUPS.flatMap((g) => g.items).find((i) => i.href === activeHref(pathname))?.label ?? "EduAI";
  const initial = user ? (user.display_name || user.email)[0]?.toUpperCase() : "";
  // On the Learn board the tutor's own top bar already has the question box, so this bar stays a status strip.
  const studio = pathname === "/learn";

  return (
    <header className="app-desktop-topbar">
      <div className="app-topbar-title">
        <span className="app-topbar-crumb">EduAI</span>
        <span aria-hidden="true">/</span>
        <strong>{current}</strong>
      </div>

      {studio ? (
        <span className="app-topbar-studio">Studio · handwritten board</span>
      ) : (
        <form
          className="app-topbar-ask"
          onSubmit={(e) => {
            e.preventDefault();
            if (question.trim().length < 2) return;
            router.push(`/learn?q=${encodeURIComponent(question.trim())}`);
            setQuestion("");
          }}
        >
          <Search size={15} aria-hidden="true" />
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask a topic to learn…"
            aria-label="Ask a topic to learn"
            maxLength={300}
          />
        </form>
      )}

      <div className="app-topbar-right">
        <span className="app-status" title={online ? "AI tutor is connected" : "AI tutor is offline"}>
          <span className={`status-dot ${online ? "" : "degraded"}`} />
          {online ? "AI on" : "AI offline"}
        </span>

        {loading ? null : user ? (
          <div className="app-account">
            <span className="app-avatar" aria-hidden="true">{initial}</span>
            <span className="app-account-name">{user.display_name || user.email}</span>
            <button
              type="button"
              className="app-topbar-btn"
              onClick={async () => {
                await signOut();
                router.push("/");
              }}
              aria-label="Log out"
            >
              <LogOut size={14} aria-hidden="true" /> Log out
            </button>
          </div>
        ) : (
          <Link href="/login" className="app-topbar-btn app-topbar-btn-primary">
            <LogIn size={14} aria-hidden="true" /> Log in
          </Link>
        )}
      </div>
    </header>
  );
}
