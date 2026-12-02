"use client";

import React from "react";
import { useTilt } from "@/components/brand/useTilt";

/**
 * A 3D preview of the board: a whiteboard that writes itself in a loop, with a pencil that follows the
 * arrow, and floating labels that sit in front of the card. It leans toward the pointer.
 */
export function HeroBoard() {
  const { ref, onMove, onLeave } = useTilt(12);
  return (
    <div className="hero-board-scene">
      <div ref={ref as React.RefObject<HTMLDivElement>} className="hero-board tilt" onPointerMove={onMove} onPointerLeave={onLeave}>
        <div className="hero-board-glare" aria-hidden="true" />
        <div className="hero-board-bar" aria-hidden="true">
          <span /> <span /> <span />
          <em>EduAI board</em>
        </div>
        <svg viewBox="0 0 400 260" className="hero-board-svg" role="img" aria-label="A whiteboard being written by the AI teacher">
          <rect x="0" y="0" width="400" height="260" fill="#ffffff" />
          <g fill="none" stroke="#3d3d3d" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
            {/* Title: a hand-drawn underline */}
            <path pathLength={1} className="hb-draw hb-d1" d="M34 52 C 120 40, 210 62, 300 48" />
            {/* Three lines of working */}
            <path pathLength={1} className="hb-draw hb-d2" d="M34 96 H 230" />
            <path pathLength={1} className="hb-draw hb-d3" d="M34 124 H 280" />
            <path pathLength={1} className="hb-draw hb-d4" d="M34 152 H 190" />
            {/* Arrow the pencil travels along */}
            <path id="hb-arrow" pathLength={1} className="hb-draw hb-d5" stroke="#0f766e" d="M46 214 C 130 176, 220 236, 352 196" />
            <path className="hb-draw hb-d6" stroke="#0f766e" d="M336 190 L352 196 L342 208" />
          </g>
          <g aria-hidden="true">
            <g>
              <path d="M-10 -4 L10 -4 L14 0 L10 4 L-10 4 Z" fill="#fbbf24" stroke="#92400e" strokeWidth="1.5" />
              <animateMotion dur="9s" repeatCount="indefinite" keyPoints="0;1;1" keyTimes="0;0.85;1" calcMode="linear" path="M46 214 C 130 176, 220 236, 352 196" />
            </g>
          </g>
        </svg>
        <div className="hero-chip hero-chip-a">Step 2 of 4</div>
        <div className="hero-chip hero-chip-b">Ashwin is writing…</div>
      </div>
    </div>
  );
}
