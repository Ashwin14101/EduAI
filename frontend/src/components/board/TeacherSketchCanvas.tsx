"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, PenTool } from "lucide-react";

const AMBER = "#ffb700";
const TEAL = "#00d4b8";
const SKY = "#38bdf8";
const CORAL = "#fb7185";
const WHITE = "#f8fafc";

const GEOMETRY_SELECTOR = "path, line, rect, circle, ellipse, polyline, polygon";

export interface TeacherSketchCanvasProps {
  topic: string;
  boardSvg: string;
  isLoadingSvg: boolean;
  activeStepIdx: number;
  totalSteps: number;
  completed: boolean;
  speed: number;
  activeStepLabel?: string;
}

/**
 * Generates clean 5-layer chalk geometry (`data-step="1..5"`) when the live
 * SVG stream has not arrived or returned empty, ensuring the teacher always draws.
 */
function buildTopicFallbackSketch(topic: string): string {
  const q = topic.toLowerCase();

  if (/\b(deriv|differen|tangent|slope|calculus|limit|x\^2|rate of change)\b/.test(q)) {
    return `<svg viewBox="0 0 640 420" xmlns="http://www.w3.org/2000/svg">
      <g data-step="1">
        <line x1="70" y1="350" x2="585" y2="350" stroke="${WHITE}" stroke-width="2" stroke-linecap="round"/>
        <line x1="110" y1="45" x2="110" y2="380" stroke="${WHITE}" stroke-width="2" stroke-linecap="round"/>
        <path d="M 575 344 L 587 350 L 575 356" fill="none" stroke="${WHITE}" stroke-width="2"/>
        <path d="M 104 55 L 110 43 L 116 55" fill="none" stroke="${WHITE}" stroke-width="2"/>
        <text x="572" y="372" fill="${WHITE}" font-size="13">x</text>
        <text x="84" y="54" fill="${WHITE}" font-size="13">y</text>
      </g>
      <g data-step="2">
        <path d="M 110 350 Q 260 325 490 70" fill="none" stroke="${SKY}" stroke-width="3" stroke-linecap="round"/>
        <text x="415" y="88" fill="${SKY}" font-size="14" font-weight="600">curve f(x)</text>
      </g>
      <g data-step="3">
        <line x1="190" y1="352" x2="480" y2="112" stroke="${AMBER}" stroke-width="2.6" stroke-linecap="round"/>
        <line x1="295" y1="265" x2="405" y2="265" stroke="${TEAL}" stroke-width="2" stroke-dasharray="5 4"/>
        <line x1="405" y1="265" x2="405" y2="174" stroke="${TEAL}" stroke-width="2" stroke-dasharray="5 4"/>
        <text x="335" y="285" fill="${TEAL}" font-size="13">dx (run)</text>
        <text x="414" y="224" fill="${TEAL}" font-size="13">dy (rise)</text>
        <text x="195" y="290" fill="${AMBER}" font-size="13" font-weight="600">Tangent Slope = dy/dx</text>
      </g>
      <g data-step="4">
        <circle cx="330" cy="236" r="6" fill="${AMBER}" stroke="${WHITE}" stroke-width="2"/>
        <line x1="330" y1="236" x2="330" y2="350" stroke="${AMBER}" stroke-width="1.5" stroke-dasharray="4 4"/>
        <text x="316" y="370" fill="${AMBER}" font-size="13">x₀</text>
        <text x="200" y="220" fill="${AMBER}" font-size="13">Point (x₀, f(x₀))</text>
      </g>
      <g data-step="5">
        <ellipse cx="330" cy="236" rx="52" ry="38" fill="none" stroke="${CORAL}" stroke-width="2" stroke-dasharray="6 4"/>
        <text x="392" y="135" fill="${CORAL}" font-size="13">Local straight line</text>
      </g>
    </svg>`;
  }

  if (/\b(gradient|descent|loss|optimi|learning rate|backprop|converg|minima)\b/.test(q)) {
    return `<svg viewBox="0 0 640 420" xmlns="http://www.w3.org/2000/svg">
      <g data-step="1">
        <line x1="75" y1="350" x2="580" y2="350" stroke="${WHITE}" stroke-width="2"/>
        <line x1="95" y1="45" x2="95" y2="375" stroke="${WHITE}" stroke-width="2"/>
        <text x="530" y="374" fill="${WHITE}" font-size="13">weights θ</text>
        <text x="52" y="55" fill="${WHITE}" font-size="13">J(θ)</text>
      </g>
      <g data-step="2">
        <path d="M 125 85 Q 335 420 545 85" fill="none" stroke="${SKY}" stroke-width="3" stroke-linecap="round"/>
        <text x="455" y="95" fill="${SKY}" font-size="14" font-weight="600">Loss Curve J(θ)</text>
      </g>
      <g data-step="3">
        <circle cx="185" cy="175" r="7" fill="${AMBER}"/>
        <path d="M 193 182 Q 230 220 258 242" fill="none" stroke="${AMBER}" stroke-width="2.6"/>
        <path d="M 248 242 L 260 244 L 256 232" fill="none" stroke="${AMBER}" stroke-width="2.4"/>
        <text x="200" y="160" fill="${AMBER}" font-size="13" font-weight="600">-η ∇J(θ)</text>
      </g>
      <g data-step="4">
        <circle cx="264" cy="246" r="6" fill="${TEAL}"/>
        <path d="M 271 250 Q 300 264 323 267" fill="none" stroke="${TEAL}" stroke-width="2.4"/>
        <text x="260" y="288" fill="${TEAL}" font-size="13">Step size η</text>
      </g>
      <g data-step="5">
        <circle cx="335" cy="252" r="24" fill="none" stroke="${CORAL}" stroke-width="2" stroke-dasharray="5 4"/>
        <circle cx="335" cy="252" r="5" fill="${CORAL}"/>
        <text x="366" y="257" fill="${CORAL}" font-size="13" font-weight="600">Minimum θ*</text>
      </g>
    </svg>`;
  }

  if (/\b(integral|area|riemann|antideriv)\b/.test(q)) {
    return `<svg viewBox="0 0 640 420" xmlns="http://www.w3.org/2000/svg">
      <g data-step="1">
        <line x1="70" y1="340" x2="585" y2="340" stroke="${WHITE}" stroke-width="2"/>
        <line x1="100" y1="48" x2="100" y2="370" stroke="${WHITE}" stroke-width="2"/>
        <text x="570" y="362" fill="${WHITE}" font-size="13">x</text>
        <text x="76" y="56" fill="${WHITE}" font-size="13">y</text>
      </g>
      <g data-step="2">
        <path d="M 110 270 C 210 130, 390 110, 540 210" fill="none" stroke="${SKY}" stroke-width="3"/>
        <text x="455" y="155" fill="${SKY}" font-size="14" font-weight="600">f(x)</text>
      </g>
      <g data-step="3">
        <rect x="200" y="182" width="44" height="158" fill="none" stroke="${TEAL}" stroke-width="2"/>
        <rect x="244" y="160" width="44" height="180" fill="none" stroke="${TEAL}" stroke-width="2"/>
        <rect x="288" y="148" width="44" height="192" fill="none" stroke="${TEAL}" stroke-width="2"/>
        <rect x="332" y="146" width="44" height="194" fill="none" stroke="${TEAL}" stroke-width="2"/>
        <text x="225" y="128" fill="${TEAL}" font-size="13">Sum thin slices f(x)·dx</text>
      </g>
      <g data-step="4">
        <line x1="200" y1="182" x2="200" y2="340" stroke="${AMBER}" stroke-width="2.5"/>
        <line x1="376" y1="146" x2="376" y2="340" stroke="${AMBER}" stroke-width="2.5"/>
        <text x="195" y="362" fill="${AMBER}" font-size="13">a</text>
        <text x="372" y="362" fill="${AMBER}" font-size="13">b</text>
      </g>
      <g data-step="5">
        <path d="M 110 230 C 210 90, 390 70, 540 170" fill="none" stroke="${CORAL}" stroke-width="1.8" stroke-dasharray="6 4"/>
        <text x="460" y="125" fill="${CORAL}" font-size="13">+ C shift</text>
      </g>
    </svg>`;
  }

  if (/\b(vector|dot product|cross product|matrix|eigen|orthogonal|magnitude)\b/.test(q)) {
    return `<svg viewBox="0 0 640 420" xmlns="http://www.w3.org/2000/svg">
      <g data-step="1">
        <line x1="90" y1="330" x2="560" y2="330" stroke="${WHITE}" stroke-width="2"/>
        <line x1="120" y1="60" x2="120" y2="360" stroke="${WHITE}" stroke-width="2"/>
        <circle cx="120" cy="330" r="4" fill="${WHITE}"/>
        <text x="95" y="352" fill="${WHITE}" font-size="13">(0,0)</text>
      </g>
      <g data-step="2">
        <line x1="120" y1="330" x2="380" y2="285" stroke="${SKY}" stroke-width="3"/>
        <path d="M 366 280 L 382 285 L 369 294" fill="none" stroke="${SKY}" stroke-width="2.5"/>
        <text x="275" y="318" fill="${SKY}" font-size="14" font-weight="600">vector a</text>
      </g>
      <g data-step="3">
        <line x1="120" y1="330" x2="290" y2="125" stroke="${TEAL}" stroke-width="3"/>
        <path d="M 277 132 L 291 123 L 288 139" fill="none" stroke="${TEAL}" stroke-width="2.5"/>
        <text x="172" y="190" fill="${TEAL}" font-size="14" font-weight="600">vector b</text>
      </g>
      <g data-step="4">
        <line x1="290" y1="125" x2="290" y2="301" stroke="${AMBER}" stroke-width="2" stroke-dasharray="5 4"/>
        <path d="M 162 323 A 45 45 0 0 0 150 294" fill="none" stroke="${AMBER}" stroke-width="2"/>
        <text x="172" y="298" fill="${AMBER}" font-size="13">θ</text>
      </g>
      <g data-step="5">
        <line x1="120" y1="330" x2="550" y2="80" stroke="${CORAL}" stroke-width="2.2" stroke-dasharray="7 5"/>
        <text x="395" y="150" fill="${CORAL}" font-size="13">Result / Projection</text>
      </g>
    </svg>`;
  }

  return `<svg viewBox="0 0 640 420" xmlns="http://www.w3.org/2000/svg">
    <g data-step="1">
      <circle cx="110" cy="210" r="46" fill="none" stroke="${SKY}" stroke-width="2.5"/>
      <text x="86" y="215" fill="${SKY}" font-size="14" font-weight="600">Input</text>
    </g>
    <g data-step="2">
      <path d="M 158 210 C 195 210, 210 210, 248 210" fill="none" stroke="${AMBER}" stroke-width="2.5"/>
      <path d="M 237 203 L 250 210 L 237 217" fill="none" stroke="${AMBER}" stroke-width="2.5"/>
      <ellipse cx="320" cy="210" rx="68" ry="52" fill="none" stroke="${AMBER}" stroke-width="2.5"/>
      <text x="278" y="215" fill="${AMBER}" font-size="14" font-weight="600">Core Rule</text>
    </g>
    <g data-step="3">
      <path d="M 320 156 C 320 105, 430 105, 480 155" fill="none" stroke="${TEAL}" stroke-width="2" stroke-dasharray="5 4"/>
      <text x="335" y="102" fill="${TEAL}" font-size="13">Step transformation</text>
    </g>
    <g data-step="4">
      <path d="M 390 210 L 478 210" fill="none" stroke="${TEAL}" stroke-width="2.5"/>
      <path d="M 467 203 L 480 210 L 467 217" fill="none" stroke="${TEAL}" stroke-width="2.5"/>
      <circle cx="530" cy="210" r="46" fill="none" stroke="${TEAL}" stroke-width="2.5"/>
      <text x="502" y="215" fill="${TEAL}" font-size="14" font-weight="600">Result</text>
    </g>
    <g data-step="5">
      <ellipse cx="320" cy="210" rx="84" ry="68" fill="none" stroke="${CORAL}" stroke-width="2" stroke-dasharray="6 5"/>
      <text x="260" y="310" fill="${CORAL}" font-size="13">Key check & boundary</text>
    </g>
  </svg>`;
}

interface ParsedSketchLayer {
  stepIdx: number;
  html: string;
}

function parseSvgIntoStepLayers(
  svgString: string,
  totalSteps: number
): { viewBox: string; layers: ParsedSketchLayer[] } {
  const safeSteps = Math.max(1, totalSteps);
  if (typeof window === "undefined" || !svgString) {
    return { viewBox: "0 0 640 420", layers: [] };
  }

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgString, "image/svg+xml");
    if (doc.querySelector("parsererror")) {
      return { viewBox: "0 0 640 420", layers: [] };
    }
    const svgEl = doc.querySelector("svg");
    if (!svgEl) return { viewBox: "0 0 640 420", layers: [] };

    const viewBox = svgEl.getAttribute("viewBox") || "0 0 640 420";
    const stepGroups = Array.from(svgEl.querySelectorAll(":scope > g[data-step]"));

    if (stepGroups.length > 0) {
      const layers: ParsedSketchLayer[] = stepGroups.map((g, idx) => {
        const rawStep = Number(g.getAttribute("data-step") || idx + 1);
        const mapped = Number.isFinite(rawStep)
          ? Math.min(safeSteps - 1, Math.max(0, rawStep - 1))
          : Math.min(safeSteps - 1, idx);
        return { stepIdx: mapped, html: g.innerHTML };
      });
      return { viewBox, layers };
    }

    const children = Array.from(svgEl.children).filter(
      (el) => el.tagName.toLowerCase() !== "defs"
    );
    if (children.length === 0) return { viewBox, layers: [] };

    const buckets: string[][] = Array.from({ length: safeSteps }, () => []);
    children.forEach((child, i) => {
      const bucketIdx = Math.min(
        safeSteps - 1,
        Math.floor((i * safeSteps) / children.length)
      );
      buckets[bucketIdx].push(child.outerHTML);
    });

    const layers: ParsedSketchLayer[] = buckets
      .map((items, stepIdx) => ({ stepIdx, html: items.join("") }))
      .filter((layer) => layer.html.trim().length > 0);

    return { viewBox, layers };
  } catch {
    return { viewBox: "0 0 640 420", layers: [] };
  }
}

export function TeacherSketchCanvas({
  topic,
  boardSvg,
  isLoadingSvg,
  activeStepIdx,
  totalSteps,
  completed,
  speed,
  activeStepLabel,
}: TeacherSketchCanvasProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [drawReplayKey, setDrawReplayKey] = useState(0);

  const effectiveSvg = useMemo(() => {
    const clean = boardSvg.trim();
    const looksLikeSlideCards = /\b1\.\s*(Intuition|Formula|Concept)\b/i.test(clean);
    if (clean && !looksLikeSlideCards) {
      return clean;
    }
    return buildTopicFallbackSketch(topic);
  }, [boardSvg, topic]);

  const { viewBox, layers } = useMemo(() => {
    const parsed = parseSvgIntoStepLayers(effectiveSvg, totalSteps);
    if (parsed.layers.length > 0) return parsed;
    return parseSvgIntoStepLayers(buildTopicFallbackSketch(topic), totalSteps);
  }, [effectiveSvg, topic, totalSteps]);

  const visibleStepIdx = completed
    ? totalSteps - 1
    : Math.min(Math.max(0, activeStepIdx), Math.max(0, totalSteps - 1));

  // Animate stroke-dashoffset sequentially inside the currently active drawing layer
  useEffect(() => {
    const root = svgRef.current;
    if (!root) return;

    const activeGroups = Array.from(
      root.querySelectorAll<SVGGElement>('g[data-drawing-active="true"]')
    );
    if (activeGroups.length === 0) return;

    const strokeMs = Math.max(360, Math.round(780 / Math.max(0.5, speed)));
    const timers: number[] = [];

    activeGroups.forEach((grp) => {
      const shapes = Array.from(grp.querySelectorAll<SVGGeometryElement>(GEOMETRY_SELECTOR));
      const labels = Array.from(grp.querySelectorAll<SVGTextElement>("text, tspan"));

      labels.forEach((lbl, li) => {
        lbl.style.opacity = "0";
        lbl.style.animation = `chalkFadeLabel 320ms ease ${Math.round(
          Math.min(700, (shapes.length * 140) / Math.max(0.5, speed)) + li * 80
        )}ms forwards`;
      });

      shapes.forEach((shape, si) => {
        let len = 360;
        try {
          if (typeof shape.getTotalLength === "function") {
            const measured = shape.getTotalLength();
            if (Number.isFinite(measured) && measured > 0) {
              len = Math.ceil(measured) + 4;
            }
          }
        } catch {
          len = 360;
        }
        const origDash = shape.getAttribute("data-orig-dash") ?? shape.getAttribute("stroke-dasharray") ?? "";
        if (!shape.hasAttribute("data-orig-dash") && origDash) {
          shape.setAttribute("data-orig-dash", origDash);
        }

        shape.style.transition = "none";
        shape.style.strokeDasharray = `${len}`;
        shape.style.strokeDashoffset = `${len}`;

        const delayMs = si * Math.max(80, Math.round(180 / Math.max(0.5, speed)));
        const t = window.setTimeout(() => {
          shape.style.transition = `stroke-dashoffset ${strokeMs}ms cubic-bezier(0.22, 1, 0.36, 1)`;
          shape.style.strokeDashoffset = "0";
          const restoreTimer = window.setTimeout(() => {
            if (origDash) {
              shape.style.strokeDasharray = origDash;
            } else {
              shape.style.strokeDasharray = "";
            }
            shape.style.strokeDashoffset = "";
          }, strokeMs + 40);
          timers.push(restoreTimer);
        }, delayMs + 20);
        timers.push(t);
      });
    });

    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [activeStepIdx, completed, drawReplayKey, layers, speed]);

  useEffect(() => {
    setDrawReplayKey((k) => k + 1);
  }, [effectiveSvg]);

  const isDrawingNow = !completed && totalSteps > 0;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
        <span style={{ fontSize: "0.78rem", fontWeight: 600, color: TEAL, display: "inline-flex", alignItems: "center", gap: "6px" }}>
          <PenTool size={13} color={isDrawingNow ? AMBER : TEAL} />
          {isDrawingNow
            ? `Drawing Step ${visibleStepIdx + 1}${activeStepLabel ? ` — ${activeStepLabel}` : ""}`
            : "Teacher Board Drawing"}
        </span>
        {isLoadingSvg && (
          <span style={{ fontSize: "0.72rem", color: AMBER, display: "inline-flex", alignItems: "center", gap: "5px" }}>
            <Loader2 size={12} className="spin" /> Updating diagram…
          </span>
        )}
      </div>

      <div style={{ width: "100%", position: "relative" }}>
        <svg
          ref={svgRef}
          viewBox={viewBox}
          xmlns="http://www.w3.org/2000/svg"
          style={{
            width: "100%",
            height: "auto",
            maxHeight: "430px",
            display: "block",
            overflow: "visible",
          }}
        >
          {layers
            .filter((layer) => layer.stepIdx <= visibleStepIdx)
            .map((layer, idx) => {
              const isCurrent = !completed && layer.stepIdx === visibleStepIdx;
              return (
                <g
                  key={`${drawReplayKey}_${layer.stepIdx}_${idx}`}
                  data-drawing-active={isCurrent ? "true" : "false"}
                  dangerouslySetInnerHTML={{ __html: layer.html }}
                />
              );
            })}
        </svg>
      </div>
    </div>
  );
}
