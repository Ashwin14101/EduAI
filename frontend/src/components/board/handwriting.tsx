/**
 * The handwriting look shared by the lesson board and the student's ink.
 *
 * Writing is one graphite pen (the same dark grey as a hand-written note), with each character
 * tilted a little differently and a light hand-drawn wobble on its edges, so it reads as written
 * by a hand rather than set in type. Everything is deterministic (seeded by the element id), so a
 * board renders the same way every time and the writing never jumps between frames.
 */

import React from "react";

/** The graphite of the student's own pen. */
export const GRAPHITE = "#3d3d3d";

/** FNV-1a hash of a string, used as the random seed for one element. */
function hashSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** A small seeded random generator (mulberry32), returning values in [0, 1). */
function seededRandom(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * One rotation per character, as an SVG `rotate` list, within +/- maxDegrees. The values depend only
 * on the seed and the character index, so text that is revealed later keeps the same tilt.
 */
export function glyphRotations(seed: string, count: number, maxDegrees = 2): string {
  const rand = seededRandom(hashSeed(seed));
  const values: string[] = [];
  for (let i = 0; i < count; i++) values.push(((rand() * 2 - 1) * maxDegrees).toFixed(2));
  return values.join(" ");
}

/** A hand-drawn wobble: the edges of what it is applied to are pushed by a little noise. */
export function WobbleFilter({ id }: { id: string }) {
  return (
    <filter id={id} x="-2%" y="-5%" width="104%" height="110%">
      <feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves="2" seed="7" result="noise" />
      <feDisplacementMap in="SourceGraphic" in2="noise" scale="1.15" xChannelSelector="R" yChannelSelector="G" />
    </filter>
  );
}
