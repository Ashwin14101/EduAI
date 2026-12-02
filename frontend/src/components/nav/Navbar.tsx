"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  Briefcase,
  CalendarDays,
  FileText,
  Info,
  Map,
  Menu,
  MessageCircle,
  Mic,
  NotebookPen,
  Settings,
  ShieldCheck,
  Target,
  X,
} from "lucide-react";
import { fetchHealth } from "@/lib/api";

interface NavItem {
  href: string;
  label: string;
  hint: string;
  icon: React.ComponentType<{ size?: number; "aria-hidden"?: boolean }>;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

// Ordered the way a student works: study first, then plan, then the rest.
// Learn (the board) replaces the old Explain page, which opened the same board.
export const NAV_GROUPS: NavGroup[] = [
  {
    title: "Study",
    items: [
      { href: "/", label: "Learn", hint: "Write lessons and solve problems on the board", icon: BookOpen },
      { href: "/materials", label: "Notes", hint: "Upload your notes and ask questions about them", icon: FileText },
      { href: "/roadmaps", label: "Roadmaps", hint: "Step-by-step paths through a subject", icon: Map },
      { href: "/doubts", label: "Ask", hint: "Ask a doubt and get a clear answer", icon: MessageCircle },
    ],
  },
  {
    title: "Plan",
    items: [
      { href: "/planner", label: "Planner", hint: "Your daily study plan before exams", icon: CalendarDays },
      { href: "/goals", label: "Goals", hint: "Set goals and track your streak", icon: Target },
      { href: "/reflection", label: "Reflect", hint: "Think about what you learned today", icon: NotebookPen },
    ],
  },
  {
    title: "More",
    items: [
      { href: "/interviews", label: "Interviews", hint: "Practise interview questions out loud", icon: Briefcase },
      { href: "/my-data", label: "My Data", hint: "See and control the data stored about you", icon: ShieldCheck },
      { href: "/about", label: "How It Works", hint: "How EduAI teaches and what it does with your data", icon: Info },
    ],
  },
];

const ALL_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

/** The item that owns this path. Nested pages (e.g. /materials/123) belong to their section. */
export function activeHref(pathname: string | null): string | null {
  if (!pathname) return null;
  if (pathname === "/") return "/";
  const match = ALL_ITEMS.filter((i) => i.href !== "/" && (pathname === i.href || pathname.startsWith(`${i.href}/`)))
    .sort((a, b) => b.href.length - a.href.length)[0];
  return match ? match.href : null;
}

export function Navbar() {
  const pathname = usePathname();
  const active = activeHref(pathname);
  const [online, setOnline] = useState<boolean>(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    fetchHealth()
      .then(() => setOnline(true))
      .catch(() => setOnline(false));
  }, []);

  // Close the mobile menu when the student moves to another page.
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  return (
    <header className="nav" role="banner">
      <div className="nav-inner">
        <Link href="/" className="nav-brand" aria-label="EduAI Home">
          <div className="nav-logo-mark">E</div>
          <span className="nav-brand-text">
            Edu<span style={{ color: "var(--accent-bright)" }}>AI</span>
          </span>
        </Link>

        {/* Desktop: grouped icons. Labels show on wide screens; on narrower ones the active item keeps its label. */}
        <nav className="nav-links" aria-label="Main navigation">
          {NAV_GROUPS.map((group, gi) => (
            <React.Fragment key={group.title}>
              {gi > 0 && <span className="nav-divider" aria-hidden="true" />}
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = active === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={`${item.label}: ${item.hint}`}
                    aria-label={item.label}
                    aria-current={isActive ? "page" : undefined}
                    className={`nav-link ${isActive ? "nav-link-active" : ""}`}
                  >
                    <Icon size={15} aria-hidden={true} />
                    <span className={isActive ? "nav-label nav-label-always" : "nav-label"}>{item.label}</span>
                  </Link>
                );
              })}
            </React.Fragment>
          ))}
        </nav>

        {/* Right actions: connection status and settings */}
        <div style={{ display: "flex", alignItems: "center", gap: "0.65rem" }}>
          <div
            title={online ? "AI tutor is connected" : "AI tutor is offline. Some features use simple fallbacks."}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              fontSize: "0.75rem",
              color: "var(--fg-muted)",
              padding: "4px 10px",
              whiteSpace: "nowrap",
              borderRadius: "999px",
              border: "1px solid var(--border)",
              background: "rgba(255,255,255,0.025)",
            }}
          >
            <span className={`status-dot ${online ? "" : "degraded"}`} />
            <span>{online ? "AI on" : "AI offline"}</span>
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
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileOpen}
            className="btn nav-mobile-btn"
            style={{ padding: "7px" }}
          >
            {mobileOpen ? <X size={16} /> : <Menu size={16} />}
          </button>
        </div>
      </div>

      {/* Mobile: the same groups, with icons and hints */}
      {mobileOpen && (
        <nav
          className="nav-drawer"
          aria-label="Main navigation"
          style={{
            borderTop: "1px solid var(--border)",
            background: "rgba(10, 11, 15, 0.98)",
            padding: "0.6rem 1rem 1rem",
            maxHeight: "calc(100vh - 68px)",
            overflowY: "auto",
          }}
        >
          {NAV_GROUPS.map((group) => (
            <div key={group.title} style={{ marginTop: "0.6rem" }}>
              <div style={{ fontSize: "0.7rem", fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--fg-muted)", padding: "0 12px 4px" }}>
                {group.title}
              </div>
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = active === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={isActive ? "page" : undefined}
                    className={`nav-link ${isActive ? "nav-link-active" : ""}`}
                    style={{ display: "flex", alignItems: "center", gap: "12px", borderRadius: "10px", padding: "10px 12px" }}
                  >
                    <Icon size={18} aria-hidden={true} />
                    <span style={{ display: "flex", flexDirection: "column" }}>
                      <span style={{ fontSize: "0.95rem", fontWeight: isActive ? 600 : 500 }}>{item.label}</span>
                      <span style={{ fontSize: "0.75rem", color: "var(--fg-muted)" }}>{item.hint}</span>
                    </span>
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
      )}
    </header>
  );
}
