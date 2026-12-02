"use client";

import { useCallback, useRef } from "react";

/**
 * 3D tilt for a card: it leans toward the pointer and lifts slightly. Updates CSS variables
 * directly, so it does not re-render the page. Does nothing for people who prefer less motion.
 */
export function useTilt(strength = 10) {
  const ref = useRef<HTMLElement | null>(null);

  const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const onMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const el = ref.current;
      if (!el || reduced()) return;
      const rect = el.getBoundingClientRect();
      const px = (e.clientX - rect.left) / rect.width - 0.5;
      const py = (e.clientY - rect.top) / rect.height - 0.5;
      el.style.setProperty("--rx", `${(-py * strength).toFixed(2)}deg`);
      el.style.setProperty("--ry", `${(px * strength).toFixed(2)}deg`);
      el.style.setProperty("--mx", `${((px + 0.5) * 100).toFixed(1)}%`);
      el.style.setProperty("--my", `${((py + 0.5) * 100).toFixed(1)}%`);
    },
    [strength]
  );

  const onLeave = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty("--rx", "0deg");
    el.style.setProperty("--ry", "0deg");
  }, []);

  return { ref, onMove, onLeave };
}
