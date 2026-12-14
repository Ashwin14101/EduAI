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
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var s=function(r){if(!r)return;var w=[r];var q=r.querySelectorAll?r.querySelectorAll("*"):[];for(var i=0;i<q.length;i++)w.push(q[i]);for(var j=0;j<w.length;j++){var e=w[j];if(!e.attributes)continue;for(var k=e.attributes.length-1;k>=0;k--){var n=e.attributes[k].name;if(n.indexOf("rtrvr-")===0)e.removeAttribute(n);}}};s(document.documentElement);var o=new MutationObserver(function(m){for(var i=0;i<m.length;i++){var t=m[i];if(t.type==="attributes"&&t.attributeName&&t.attributeName.indexOf("rtrvr-")===0&&t.target&&t.target.removeAttribute){t.target.removeAttribute(t.attributeName);}else if(t.addedNodes){for(var j=0;j<t.addedNodes.length;j++)s(t.addedNodes[j]);}}});o.observe(document.documentElement,{attributes:true,childList:true,subtree:true});window.addEventListener("load",function(){setTimeout(function(){o.disconnect();},4000);},{once:true});}catch(_){}})();`,
          }}
        />
      </head>
      <body suppressHydrationWarning>
        <ThreeDProvider>
          <div className="app-shell" style={{ position: "relative", zIndex: 1 }} suppressHydrationWarning>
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
