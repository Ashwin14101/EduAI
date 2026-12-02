"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { Navbar } from "@/components/nav/Navbar";
import { AppTopBar } from "@/components/nav/AppTopBar";

/** The sidebar, top bar and footer frame every page, except the full-page login screen. */
export function AppChrome({ children, footer }: { children: React.ReactNode; footer: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname === "/login") {
    return <main id="main-content">{children}</main>;
  }
  return (
    <>
      <Navbar />
      <div className="app-content">
        <AppTopBar />
        <main id="main-content" style={{ flex: 1 }}>
          <div key={pathname} className="page-enter">
            {children}
          </div>
        </main>
        {footer}
      </div>
    </>
  );
}
