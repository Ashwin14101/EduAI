"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  Briefcase,
  CalendarDays,
  ChevronDown,
  FileText,
  House,
  Info,
  LogIn,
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
import { Logo } from "@/components/brand/Logo";

interface NavItem {
  href: string;
  label: string;
  hint: string;
  icon: React.ComponentType<{ size?: number; "aria-hidden"?: boolean }>;
}

interface NavGroup {
  title: string;
  items: NavItem[];
  /** The core of the product gets the accent heading and sits first. */
  flagship?: boolean;
  /** Quieter extras: folded away until opened (or until the student is on one of their pages). */
  collapsible?: boolean;
}

// The product is the board and the notes that feed it. Everything else lives under "More" so the sidebar
// stays calm. Learn (the board) replaces the old Explain page, which opened the same board.
export const NAV_GROUPS: NavGroup[] = [
  {
    title: "Study",
    flagship: true,
    items: [
      { href: "/learn", label: "Learn board", hint: "Write lessons and solve problems on the board", icon: BookOpen },
      { href: "/materials", label: "Notes & cards", hint: "Upload your notes and ask questions about them", icon: FileText },
    ],
  },
  {
    title: "More",
    collapsible: true,
    items: [
      { href: "/doubts", label: "Ask a doubt", hint: "Ask a doubt and get a clear answer", icon: MessageCircle },
      { href: "/roadmaps", label: "Roadmaps", hint: "Step-by-step paths through a subject", icon: Map },
      { href: "/interviews", label: "Mock interviews", hint: "Practise interview questions out loud", icon: Briefcase },
      { href: "/planner", label: "Exam planner", hint: "Your daily study plan before exams", icon: CalendarDays },
      { href: "/goals", label: "Goals & streak", hint: "Set goals and track your streak", icon: Target },
      { href: "/reflection", label: "Weekly reflection", hint: "Think about what you learned today", icon: NotebookPen },
      { href: "/my-data", label: "My data & privacy", hint: "See and control the data stored about you", icon: ShieldCheck },
      { href: "/about", label: "How it works", hint: "How EduAI teaches and what it does with your data", icon: Info },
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
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    fetchHealth()
      .then(() => setOnline(true))
      .catch(() => setOnline(false));
  }, []);

  // Close the mobile menu when the student moves to another page.
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const status = (
    <div
      className="app-status"
      title={online ? "AI tutor is connected" : "AI tutor is offline. Some features use simple fallbacks."}
    >
      <span className={`status-dot ${online ? "" : "degraded"}`} />
      <span>{online ? "AI on" : "AI offline"}</span>
    </div>
  );

  return (
    <>
      {/* Desktop: a left sidebar for moving around the app */}
      <aside className="app-sidebar" aria-label="Main navigation">
        <Link href="/" className="app-sidebar-brand" aria-label="EduAI Home">
          <Logo size={34} />
          <span className="nav-brand-text">
            Edu<span style={{ color: "var(--accent-bright)" }}>AI</span>
          </span>
        </Link>

        <div className="app-sidebar-groups">
          <Link
            href="/"
            aria-current={active === "/" ? "page" : undefined}
            className={`app-sidebar-link ${active === "/" ? "app-sidebar-link-active" : ""}`}
          >
            <House size={17} aria-hidden={true} />
            <span>Home</span>
          </Link>
          {NAV_GROUPS.map((group) => {
            const open = !group.collapsible || moreOpen || group.items.some((i) => i.href === active);
            return (
            <div key={group.title} className="app-sidebar-group">
              {group.collapsible ? (
                <button
                  type="button"
                  className="app-sidebar-title app-sidebar-title-button"
                  aria-expanded={open}
                  aria-controls={`nav-group-${group.title}`}
                  onClick={() => setMoreOpen((v) => !v)}
                >
                  <span>{group.title}</span>
                  <ChevronDown size={14} aria-hidden={true} style={{ transform: open ? "rotate(180deg)" : "none", transition: "transform 0.15s ease" }} />
                </button>
              ) : (
                <div className={`app-sidebar-title${group.flagship ? " app-sidebar-title-flagship" : ""}`}>{group.title}</div>
              )}
              <div id={`nav-group-${group.title}`} hidden={!open}>
              {open ? group.items.map((item) => {
                const Icon = item.icon;
                const isActive = active === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={item.hint}
                    aria-current={isActive ? "page" : undefined}
                    className={`app-sidebar-link ${isActive ? "app-sidebar-link-active" : ""}`}
                  >
                    <Icon size={17} aria-hidden={true} />
                    <span>{item.label}</span>
                  </Link>
                );
              }) : null}
              </div>
            </div>
            );
          })}
        </div>

        <div className="app-sidebar-foot">
          {status}
          <Link href="/settings" className="app-sidebar-link" aria-label="Settings">
            <Settings size={17} aria-hidden={true} />
            <span>Settings</span>
          </Link>
        </div>
      </aside>

      {/* Phone and tablet: a top bar that opens the same menu */}
      <header className="app-topbar" role="banner">
        <Link href="/" className="app-sidebar-brand" aria-label="EduAI Home">
          <Logo size={34} />
          <span className="nav-brand-text">
            Edu<span style={{ color: "var(--accent-bright)" }}>AI</span>
          </span>
        </Link>
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          {status}
          <button
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileOpen}
            className="btn"
            style={{ padding: "7px" }}
          >
            {mobileOpen ? <X size={16} /> : <Menu size={16} />}
          </button>
        </div>

        {mobileOpen && (
          <nav className="app-drawer" aria-label="Main navigation (menu)">
            {NAV_GROUPS.map((group) => (
              <div key={group.title} style={{ marginTop: "0.6rem" }}>
                <div className={`app-sidebar-title${group.flagship ? " app-sidebar-title-flagship" : ""}`}>{group.title}</div>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = active === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={isActive ? "page" : undefined}
                      className={`app-sidebar-link ${isActive ? "app-sidebar-link-active" : ""}`}
                    >
                      <Icon size={18} aria-hidden={true} />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            ))}
            <div style={{ marginTop: "0.8rem", paddingTop: "0.6rem", borderTop: "1px solid var(--border)" }}>
              <Link href="/login" className="app-sidebar-link">
                <LogIn size={18} aria-hidden={true} />
                <span>Log in or create account</span>
              </Link>
            </div>
          </nav>
        )}
      </header>
    </>
  );
}
