import type { Metadata } from "next";
import React from "react";
import Link from "next/link";
import { AppChrome } from "@/components/nav/AppChrome";
import { ThreeDProvider } from "@/components/3d/ThreeDProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "EduAI — Your Personal AI Educator",
  description:
    "Ask any math, coding, or science question and learn visually with on-demand chalkboards, interactive 3D visuals, and guided practice.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Caveat:wght@500;600;700&family=Instrument+Serif&family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
        />
      </head>
      <body>
        <ThreeDProvider>
          <div className="app-shell" style={{ position: "relative", zIndex: 1 }}>
            <AppChrome
              footer={
                <footer className="footer" role="contentinfo">
                  <div className="footer-inner container">
                    <div style={{ display: "flex", alignItems: "center", gap: "0.65rem" }}>
                      <span className="font-serif" style={{ fontSize: "1.2rem" }}>
                        Edu<span style={{ color: "var(--accent-bright)" }}>AI</span>
                      </span>
                      <span style={{ fontSize: "0.78rem", color: "var(--fg-dim)" }}>Visual AI Tutor</span>
                    </div>
                    <nav className="footer-links" aria-label="Footer navigation">
                      <Link href="/about" className="footer-link">How It Works</Link>
                      <Link href="/settings" className="footer-link">Settings</Link>
                    </nav>
                  </div>
                </footer>
              }
            >
              {children}
            </AppChrome>
          </div>
        </ThreeDProvider>
      </body>
    </html>
  );
}
