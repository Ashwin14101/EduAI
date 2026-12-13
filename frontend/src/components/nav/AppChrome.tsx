"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { Navbar } from "@/components/nav/Navbar";
import { AppTopBar } from "@/components/nav/AppTopBar";

/**
 * The sidebar, top bar and footer frame every page, except the full-page login screen.
 * The Learn board is a studio: it drops the footer so the board gets the full height.
 */
export function AppChrome({ children, footer }: { children: React.ReactNode; footer: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname === "/login") {
    return <main id="main-content">{children}</main>;
  }
  const studio = pathname === "/learn";
  return (
    <>
      <Navbar />
      <div className={`app-content${studio ? " app-content-studio" : ""}`}>
        <AppTopBar />
        <main id="main-content" style={{ flex: 1 }}>
          <div key={pathname} className="page-enter">
            {children}
          </div>
        </main>
        {studio ? null : footer}
      </div>
    </>
  );
}
