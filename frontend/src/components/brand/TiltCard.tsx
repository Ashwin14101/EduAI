"use client";

import React from "react";
import Link from "next/link";
import { useTilt } from "@/components/brand/useTilt";

/** A link card that leans toward the pointer and shows a soft light that follows it. */
export function TiltCard({ href, children }: { href: string; children: React.ReactNode }) {
  const { ref, onMove, onLeave } = useTilt(9);
  return (
    <Link
      href={href}
      ref={ref as React.RefObject<HTMLAnchorElement>}
      className="home-card tilt"
      onPointerMove={onMove}
      onPointerLeave={onLeave}
    >
      <span className="tilt-glare" aria-hidden="true" />
      {children}
    </Link>
  );
}
