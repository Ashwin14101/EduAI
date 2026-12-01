"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Settings, X } from "lucide-react";
import { fetchHealth } from "@/lib/api";

// Order follows the learning loop: practise, plan, track progress, reflect, then reference
// material, and finally data controls and the About page.
const NAV_ITEMS = [
  { href: "/", label: "Learn" },
  { href: "/planner", label: "Planner" },
  { href: "/goals", label: "Goals" },
  { href: "/reflection", label: "Reflection" },
  { href: "/materials", label: "Notes" },
  { href: "/doubts", label: "Doubts" },
  { href: "/explain", label: "Explain" },
  { href: "/roadmaps", label: "Roadmaps" },
  { href: "/interviews", label: "Interviews" },
  { href: "/my-data", label: "My Data" },
  { href: "/about", label: "How It Works" },
];

export function Navbar() {
  const pathname = usePathname();
  const [online, setOnline] = useState<boolean>(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    fetchHealth()
      .then(() => setOnline(true))
      .catch(() => setOnline(false));
  }, []);

  return (
    <header className="nav" role="banner">
      <div className="nav-inner">
        <Link href="/" className="nav-brand" aria-label="EduAI Home">
          <div className="nav-logo-mark">E</div>
          <span className="nav-brand-text">
            Edu<span style={{ color: "var(--accent-bright)" }}>AI</span>
          </span>
        </Link>

        {/* Clean Center Pills */}
        <nav className="nav-links" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`nav-link ${active ? "nav-link-active" : ""}`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Right Actions — clean status dot & settings gear */}
        <div style={{ display: "flex", alignItems: "center", gap: "0.65rem" }}>
          <div
            title={online ? "AI server connected" : "Offline fallback mode"}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              fontSize: "0.75rem",
              color: "var(--fg-muted)",
              padding: "4px 10px",
              borderRadius: "999px",
              border: "1px solid var(--border)",
              background: "rgba(255,255,255,0.025)",
            }}
          >
            <span className={`status-dot ${online ? "" : "degraded"}`} />
            <span>{online ? "Online" : "Offline"}</span>
          </div>

          <Link
            href="/settings"
            aria-label="Settings"
            title="Settings"
            className="btn"
            style={{ padding: "7px", borderRadius: "999px", borderColor: "var(--border)" }}
          >
            <Settings size={15} />
          </Link>

          <button
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label="Toggle mobile menu"
            className="btn nav-mobile-btn"
            style={{ padding: "7px" }}
          >
            {mobileOpen ? <X size={16} /> : <Menu size={16} />}
          </button>
        </div>
      </div>

      {/* Responsive Mobile Drawer */}
      {mobileOpen && (
        <div
          style={{
            borderTop: "1px solid var(--border)",
            background: "rgba(10, 11, 15, 0.98)",
            padding: "0.85rem 1.5rem",
            display: "flex",
            flexDirection: "column",
            gap: "0.4rem",
          }}
        >
          {NAV_ITEMS.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`nav-link ${active ? "nav-link-active" : ""}`}
                style={{ borderRadius: "8px", padding: "9px 12px" }}
              >
                {item.label}
              </Link>
            );
          })}
        </div>
      )}
    </header>
  );
}
