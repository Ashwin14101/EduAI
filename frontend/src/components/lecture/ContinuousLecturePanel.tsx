"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  FastForward,
  HelpCircle,
  Pause,
  Play,
} from "lucide-react";
import {
  CourseAct,
  CourseBeatResponse,
  CoursePlanResponse,
  generateCourseBeatApi,
  planCourseApi,
} from "@/lib/api";
import { SoraAgentHost } from "@/components/voice/SoraAgentHost";

export interface ContinuousLecturePanelProps {
  plan: CoursePlanResponse;
  personaName: string;
  personaVoice: string;
  personaPortraitUrl?: string;
  isGeneratingPortrait?: boolean;
  learningStyle: string;
  activePackId?: string | null;
  advanceSignal?: number;
  autoAdvance?: boolean;
  playbackSpeed?: number;
  onAutoAdvanceChange?: (next: boolean) => void;
  onSpeedChange?: (speed: number) => void;
  liveSpokenLine?: string;
  onBeatLoaded: (beat: CourseBeatResponse) => void;
  onGeneratePortrait: () => void;
  onExitLecture: () => void;
}

export function ContinuousLecturePanel({
  plan,
  personaName,
  personaVoice,
  personaPortraitUrl,
  isGeneratingPortrait = false,
  learningStyle,
  activePackId,
  advanceSignal = 0,
  autoAdvance: controlledAutoAdvance,
  playbackSpeed = 1,
  onAutoAdvanceChange,
  onSpeedChange,
  liveSpokenLine,
  onBeatLoaded,
  onGeneratePortrait,
  onExitLecture,
}: ContinuousLecturePanelProps) {
  const [acts, setActs] = useState<CourseAct[]>(plan.acts);
  const [currentIdx, setCurrentIdx] = useState<number>(0);
  const [beat, setBeat] = useState<CourseBeatResponse | null>(null);
  const [isLoadingBeat, setIsLoadingBeat] = useState<boolean>(false);
  const [localAutoAdvance, setLocalAutoAdvance] = useState<boolean>(true);
  const autoAdvance = controlledAutoAdvance ?? localAutoAdvance;
  const setAutoAdvance = (next: boolean | ((p: boolean) => boolean)) => {
    const val = typeof next === "function" ? next(autoAdvance) : next;
    setLocalAutoAdvance(val);
    onAutoAdvanceChange?.(val);
  };
  const [interruptInput, setInterruptInput] = useState<string>("");

  const prefetchCacheRef = useRef<Record<number, Promise<CourseBeatResponse> | undefined>>({});
  const actsRef = useRef<CourseAct[]>(plan.acts);
  actsRef.current = acts;
  const summaryRef = useRef<string>("");
  const extendingRef = useRef<boolean>(false);

  const fetchOrPrefetch = (targetIdx: number, act: CourseAct, prevSummary: string) => {
    const existing = prefetchCacheRef.current[targetIdx];
    if (existing) return existing;
    const req = generateCourseBeatApi({
      course_id: plan.course_id,
      topic: plan.topic,
      act_number: act.act_number,
      total_acts: Math.max(actsRef.current.length, act.act_number),
      act_title: act.title,
      focus_objective: act.focus_objective,
      persona_slug: plan.persona_slug,
      learning_style: learningStyle,
      previous_summary: prevSummary,
      active_pack_id: activePackId || null,
    });
    prefetchCacheRef.current[targetIdx] = req;
    req.catch(() => {
      delete prefetchCacheRef.current[targetIdx];
    });
    return req;
  };

  const maybeExtendSyllabus = async () => {
    if (extendingRef.current) return;
    extendingRef.current = true;
    try {
      const more = await planCourseApi({
        topic: plan.topic,
        goal: "Continue the lecture seamlessly into deeper applications, edge cases, and proofs.",
        depth: "focused",
        persona_slug: plan.persona_slug,
        learning_style: learningStyle,
        active_pack_id: activePackId || null,
        completed_titles: actsRef.current.map((a) => a.title),
      });
      if (more.acts.length > 0) {
        setActs((prev) => {
          const seen = new Set(prev.map((a) => a.title.toLowerCase()));
          const fresh = more.acts.filter((a) => !seen.has(a.title.toLowerCase()));
          return fresh.length > 0 ? [...prev, ...fresh] : prev;
        });
      }
    } catch {
      // keep existing syllabus if extension request fails
    } finally {
      extendingRef.current = false;
    }
  };

  const loadActBeat = async (idx: number, interruptQuestion = "") => {
    let targetAct = actsRef.current[idx];
    if (!targetAct) {
      await maybeExtendSyllabus();
      targetAct = actsRef.current[idx];
    }
    if (!targetAct) {
      const nextNum = idx + 1;
      targetAct = {
        act_number: nextNum,
        title: `${plan.topic} — Part ${nextNum}: Deep Synthesis`,
        estimated_minutes: 6,
        focus_objective: `Advance beyond earlier chapters into deeper derivations, edge cases, and practice of ${plan.topic}.`,
        recommended_canvas: "chalkboard",
        key_terms: ["Advanced Mastery", "Synthesis"],
      };
      setActs((prev) => [...prev, targetAct]);
    }

    setIsLoadingBeat(true);
    try {
      const cachedPromise = !interruptQuestion ? prefetchCacheRef.current[idx] : undefined;
      const result = cachedPromise
        ? await cachedPromise
        : await generateCourseBeatApi({
            course_id: plan.course_id,
            topic: plan.topic,
            act_number: targetAct.act_number,
            total_acts: Math.max(actsRef.current.length, targetAct.act_number),
            act_title: targetAct.title,
            focus_objective: targetAct.focus_objective,
            persona_slug: plan.persona_slug,
            learning_style: learningStyle,
            previous_summary: summaryRef.current,
            interrupt_question: interruptQuestion,
            active_pack_id: activePackId || null,
          });
      setBeat(result);
      const nextSummary = result.summary_for_next_beat || result.act_title;
      summaryRef.current = nextSummary;
      onBeatLoaded(result);

      // Lookahead 2-ahead prefetch (N+1 and N+2) so chapter transitions have near-zero latency
      const act1 = actsRef.current[idx + 1];
      if (act1) {
        fetchOrPrefetch(idx + 1, act1, nextSummary);
      }
      const act2 = actsRef.current[idx + 2];
      if (act2) {
        fetchOrPrefetch(idx + 2, act2, `${nextSummary} -> ${act1?.title ?? ""}`);
      }
      // Dynamically plan more AI chapters whenever nearing the end of the current syllabus
      if (idx + 2 >= actsRef.current.length) {
        void maybeExtendSyllabus();
      }
    } finally {
      setIsLoadingBeat(false);
    }
  };

  useEffect(() => {
    setActs(plan.acts);
    prefetchCacheRef.current = {};
    summaryRef.current = "";
    setCurrentIdx(0);
    loadActBeat(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan.course_id, plan.topic]);

  const handleAdvance = () => {
    const next = currentIdx + 1;
    setCurrentIdx(next);
    loadActBeat(next);
  };

  useEffect(() => {
    if (advanceSignal > 0 && autoAdvance && !isLoadingBeat) {
      handleAdvance();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [advanceSignal]);

  const handleInterruptSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!interruptInput.trim() || isLoadingBeat) return;
    const q = interruptInput.trim();
    setInterruptInput("");
    loadActBeat(currentIdx, q);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden" }}>
      {/* Lecture Controls Header */}
      <div style={{ padding: "8px 14px", borderBottom: "1px solid var(--border)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
        <span style={{ fontSize: "0.76rem", color: "#00d4b8", fontWeight: 600 }}>
          Ch {currentIdx + 1} / {acts.length} · ~{acts.reduce((s, a) => s + a.estimated_minutes, 0)}m
        </span>
        <div style={{ display: "flex", gap: "5px", alignItems: "center" }}>
          {onSpeedChange && (
            <button
              type="button"
              onClick={() => onSpeedChange(playbackSpeed === 1 ? 1.5 : playbackSpeed === 1.5 ? 2 : 1)}
              className="btn"
              style={{ padding: "4px 8px", fontSize: "0.72rem", borderRadius: "999px" }}
              title="Cycle playback speed"
            >
              {playbackSpeed}x
            </button>
          )}
          <button
            type="button"
            onClick={() => setAutoAdvance((p) => !p)}
            className="btn"
            style={{
              padding: "4px 10px",
              fontSize: "0.73rem",
              borderRadius: "999px",
              borderColor: autoAdvance ? "rgba(0,212,184,0.45)" : undefined,
              color: autoAdvance ? "#00d4b8" : undefined,
            }}
          >
            {autoAdvance ? <Play size={11} /> : <Pause size={11} />}
            {autoAdvance ? "Auto-Next" : "Paused"}
          </button>
          <button type="button" onClick={onExitLecture} className="btn" style={{ padding: "4px 10px", fontSize: "0.73rem", borderRadius: "999px" }}>
            Chat
          </button>
        </div>
      </div>

      {/* Minimal Scrollable Body: Avatar + Live Conversation Script */}
      <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "12px 14px", display: "flex", flexDirection: "column", gap: "12px" }}>
        <SoraAgentHost
          name={personaName}
          role={plan.topic}
          portraitUrl={personaPortraitUrl}
          isGeneratingPortrait={isGeneratingPortrait}
          speechText={liveSpokenLine || beat?.narration_script || "Preparing lesson…"}
          voice={personaVoice}
          autoSpeak={false}
          onGeneratePortrait={onGeneratePortrait}
        />

        {/* Compact Chapter Indicator */}
        <select
          value={currentIdx}
          onChange={(e) => {
            const idx = Number(e.target.value);
            setCurrentIdx(idx);
            loadActBeat(idx);
          }}
          aria-label="Select lecture chapter"
          style={{
            padding: "8px 10px",
            borderRadius: "10px",
            background: "rgba(255,255,255,0.03)",
            border: "1px solid var(--border)",
            color: "var(--fg)",
            fontSize: "0.8rem",
            cursor: "pointer",
          }}
        >
          {acts.map((act, idx) => (
            <option key={`${act.act_number}_${idx}`} value={idx}>
              Chapter {idx + 1}: {act.title}
            </option>
          ))}
        </select>

        {isLoadingBeat ? (
          <div className="thinking-shimmer" style={{ padding: "12px", borderRadius: "10px", fontSize: "0.84rem", color: "#ffb700" }}>
            Preparing next chapter…
          </div>
        ) : (
          beat && (
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: "10px",
                  background: "rgba(255, 255, 255, 0.03)",
                  border: "1px solid var(--border)",
                  fontSize: "0.84rem",
                  color: "var(--fg)",
                  lineHeight: 1.6,
                }}
              >
                {beat.narration_script}
              </div>
            </div>
          )
        )}
      </div>

      {/* Bottom Interrupt / Next Chapter Controls */}
      <div style={{ padding: "10px 14px", borderTop: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: "8px" }}>
        <form onSubmit={handleInterruptSubmit} style={{ display: "flex", gap: "6px" }}>
          <input
            value={interruptInput}
            onChange={(e) => setInterruptInput(e.target.value)}
            placeholder="Interrupt lecture: 'Wait, what does line 2 mean?'"
            style={{
              flex: 1,
              background: "#090a0e",
              border: "1px solid var(--border-strong)",
              borderRadius: "9px",
              padding: "7px 10px",
              color: "var(--fg)",
              fontSize: "0.8rem",
              outline: "none",
            }}
          />
          <button type="submit" disabled={!interruptInput.trim() || isLoadingBeat} className="btn" style={{ padding: "7px 10px", fontSize: "0.78rem" }}>
            <HelpCircle size={13} /> Ask
          </button>
          <button type="button" onClick={handleAdvance} disabled={isLoadingBeat} className="btn btn-primary" style={{ padding: "7px 12px", fontSize: "0.78rem" }}>
            <FastForward size={13} /> Next Chapter
          </button>
        </form>
      </div>
    </div>
  );
}
