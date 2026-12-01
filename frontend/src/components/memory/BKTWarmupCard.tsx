"use client";

import React, { useState } from "react";
import { Clock, Flame, CheckCircle2, ChevronDown, RefreshCw } from "lucide-react";
import type { WarmupRecap } from "@/lib/api";

interface BKTWarmupCardProps {
  recap: WarmupRecap;
  onDismiss?: () => void;
}

/**
 * BKTWarmupCard — renders the 60-second forgetting-curve login recap.
 * Shows how mastery decayed while the student was away, plus the weakest
 * skills recommended for review. Pure presentational component.
 */
export function BKTWarmupCard({ recap, onDismiss }: BKTWarmupCardProps) {
  const [expanded, setExpanded] = useState(false);

  const entries = Object.entries(recap.skill_decays);
  const reviewSkills = recap.recommended_review_skills;
  const maxDelta = entries.length
    ? Math.max(...entries.map(([, e]) => Math.abs(e.delta)))
    : 0;
  const needsReview = maxDelta > 0.1; // amber threshold

  return (
    <div className="rounded-2xl border border-amber-400/30 bg-amber-50/10 p-4 text-sm shadow-lg">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-amber-400" />
          <span className="font-semibold text-amber-100">Knowledge Refresh</span>
        </div>
        {onDismiss && (
          <button
            onClick={onDismiss}
            className="rounded-md px-2 py-1 text-xs text-amber-300/70 hover:bg-amber-400/10 hover:text-amber-200"
          >
            ✕
          </button>
        )}
      </div>

      {/* Message */}
      <p className="mt-2 text-xs leading-relaxed text-amber-200/80">{recap.warmup_message}</p>

      {/* Time away */}
      <div className="mt-2 flex items-center gap-2 rounded-lg bg-black/20 px-3 py-2">
        <Flame className="h-3.5 w-3.5 text-amber-400" />
        <span className="text-xs text-amber-100/90">
          Time away: <strong>{recap.elapsed_hours} hours</strong>
        </span>
      </div>

      {/* Expandable decay list */}
      <button
        onClick={() => setExpanded((s) => !s)}
        className="mt-2 flex w-full items-center justify-between rounded-lg px-2 py-1 text-xs text-amber-200/70 hover:bg-amber-400/5"
      >
        <span>{expanded ? "Hide details" : `Show ${entries.length} skill change${entries.length === 1 ? "" : "s"}`}</span>
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${expanded ? "rotate-180" : ""}`} />
      </button>

      {expanded && (
        <ul className="mt-1 space-y-1">
          {entries.map(([skill, e]) => (
            <li
              key={skill}
              className="flex items-center justify-between rounded-md bg-black/20 px-3 py-1.5 text-xs"
            >
              <span className="font-mono text-amber-100">{skill}</span>
              <span className="flex items-center gap-2">
                <span className="text-amber-200/60">{e.previous_mastery.toFixed(2)}</span>
                <span className="text-amber-400">→</span>
                <span className={e.delta < 0 ? "text-red-300" : "text-emerald-300"}>
                  {e.current_mastery.toFixed(2)}
                </span>
                <span className={`text-[10px] ${e.delta < 0 ? "text-red-400/70" : "text-emerald-400/70"}`}>
                  ({e.delta >= 0 ? "+" : ""}{e.delta.toFixed(3)})
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}

      {/* Footer actions */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {needsReview && reviewSkills.length > 0 ? (
          <button className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-black hover:bg-amber-400">
            <RefreshCw className="h-3.5 w-3.5" />
            Review {reviewSkills.join(", ")}
          </button>
        ) : (
          <span className="flex items-center gap-1.5 rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs font-medium text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Mastery is solid — no review needed
          </span>
        )}
      </div>
    </div>
  );
}
