"use client";

import React, { useCallback, useState } from "react";

/**
 * The EduAI mark: an amber badge with an "E" that is written with a pen when the page loads.
 * It tilts toward the pointer in 3D, glows on hover, and throws sparks when clicked.
 */
export function Logo({ size = 34, interactive = true }: { size?: number; interactive?: boolean }) {
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [hover, setHover] = useState(false);
  const [sparkKey, setSparkKey] = useState(0);

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLSpanElement>) => {
      if (!interactive) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const px = (e.clientX - rect.left) / rect.width - 0.5;
      const py = (e.clientY - rect.top) / rect.height - 0.5;
      setTilt({ x: -py * 26, y: px * 30 });
    },
    [interactive]
  );

  const sparks = Array.from({ length: 10 }, (_, i) => {
    const angle = (i / 10) * Math.PI * 2;
    return { dx: Math.cos(angle) * 34, dy: Math.sin(angle) * 34, delay: (i % 3) * 20 };
  });

  return (
    <span
      className="logo-stage"
      style={{ width: size, height: size }}
      onPointerMove={onPointerMove}
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => {
        setHover(false);
        setTilt({ x: 0, y: 0 });
      }}
      onClick={() => interactive && setSparkKey((k) => k + 1)}
      role="img"
      aria-label="EduAI logo"
    >
      <span
        className={`logo-body ${hover ? "logo-hover" : ""}`}
        style={{ transform: `perspective(360px) rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)` }}
      >
        <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden="true">
          <defs>
            <linearGradient id="logo-grad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#fde68a" />
              <stop offset="1" stopColor="#f59e0b" />
            </linearGradient>
          </defs>
          <rect x="1" y="1" width="38" height="38" rx="11" fill="url(#logo-grad)" />
          <g fill="none" stroke="#07080b" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round">
            <path className="logo-draw" pathLength={1} style={{ animationDelay: "0ms" }} d="M12.5 10 V30" />
            <path className="logo-draw" pathLength={1} style={{ animationDelay: "220ms" }} d="M12.5 10 H27" />
            <path className="logo-draw" pathLength={1} style={{ animationDelay: "440ms" }} d="M12.5 20 H24" />
            <path className="logo-draw" pathLength={1} style={{ animationDelay: "660ms" }} d="M12.5 30 H28" />
          </g>
        </svg>
      </span>
      {sparkKey > 0 ? (
        <span key={sparkKey} className="logo-sparks" aria-hidden="true">
          {sparks.map((s, i) => (
            <span
              key={i}
              className="logo-spark"
              style={{ "--dx": `${s.dx}px`, "--dy": `${s.dy}px`, animationDelay: `${s.delay}ms` } as React.CSSProperties}
            />
          ))}
        </span>
      ) : null}
    </span>
  );
}
