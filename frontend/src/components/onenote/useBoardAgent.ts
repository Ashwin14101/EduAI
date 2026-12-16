/**
 * useBoardAgent: drives the unified OneNote board (`window.eduBoard`) via live SSE streaming.
 *
 * - Single request (`askAgent`): reads current OneNote ink, streams handwritten steps onto the board,
 *   paces each stroke to match real human stylus writing duration (`estimateItemWriteMs`), and speaks aloud.
 * - Continuous 1-Hour Lecture (`startContinuousLecture`): writes everything down the SAME endless OneNote sheet
 *   (`y = 96 -> 24000`), starting Part 1 in ~2s via SSE and prefetching Part k+1 in the background using
 *   `nextSubtopic` + `cursorY` while Part k is still writing and speaking (<50ms inter-part transition, zero clicks).
 * - Live Interrupt (`interruptOrAsk`): answers a student follow-up right at the current bottom Y on the same board,
 *   then automatically resumes an active 1-hour lecture below it.
 */

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BOARD_W, estimateItemWriteMs } from "@/components/onenote/inkStore";
import { wrapNoteLines } from "@/components/onenote/boardTools";
import {
  BoardAgentDoneMeta,
  BoardAgentStep,
  BoardToolCall,
  ExplainLevel,
  streamBoardAgent,
} from "@/lib/explainApi";
import {
  SpeechHandle,
  SpeechStartMeta,
  preloadTutorSpeech,
  resetSpeechPreloadQueue,
  startTutorSpeech,
} from "@/lib/speechPlayer";

const STEP_SETTLE_MS = 60;
const MAX_LECTURE_PARTS = 40;

export interface BoardAgentOptions {
  pageIndex: number;
  level: ExplainLevel;
  activePackId?: string | null;
}

export interface ContinuousLectureOptions {
  topic: string;
  pageIndex: number;
  level: ExplainLevel;
  activePackId?: string | null;
}

export interface TranscriptEntry {
  id: string;
  role: "student" | "tutor";
  title?: string;
  text: string;
  partNumber?: number;
}

export interface LectureSectionSummary {
  partNumber: number;
  title: string;
  status: "writing" | "completed" | "prefetched";
  /** Sheet height (px in board units) where this part starts writing. Used by the outline to jump to it. */
  startY?: number;
}

export interface BoardAgentState {
  isStreaming: boolean;
  isWriting: boolean;
  isPaused: boolean;
  waitingForNext: boolean;
  isSpeaking: boolean;
  fastForwardActive: boolean;
  autoWrite: boolean;
  voiceEnabled: boolean;
  playbackSpeed: number;
  lectureActive: boolean;
  lectureTopic: string;
  currentPartNumber: number;
  lectureSections: LectureSectionSummary[];
  transcript: TranscriptEntry[];
  statusMessage: string;
  errorMessage: string;
  currentStep: BoardAgentStep | null;
  stepsReceived: BoardAgentStep[];
  stepsExecutedCount: number;
  lastToolLog: string[];
  sectionFocusY: number | null;
  jumpToSection: (y: number) => void;
  mouthEnergyRef: React.MutableRefObject<number>;
  askAgent: (prompt: string, opts: BoardAgentOptions, displayLabel?: string) => Promise<void>;
  startContinuousLecture: (opts: ContinuousLectureOptions) => Promise<void>;
  interruptOrAsk: (prompt: string, opts: BoardAgentOptions) => Promise<void>;
  clearTranscript: () => void;
  setAutoWrite: (next: boolean) => void;
  setVoiceEnabled: (next: boolean) => void;
  setPlaybackSpeed: (next: number) => void;
  /** Change how the teacher teaches (style slug) and which voice speaks. */
  setTeachingStyle: (slug: string, voice: string) => void;
  togglePause: () => void;
  nextStep: () => void;
  showAllNow: () => void;
  stop: () => void;
}

interface InFlightPart {
  partNumber: number;
  title: string;
  steps: BoardAgentStep[];
  done: boolean;
  meta: BoardAgentDoneMeta | null;
  error: string | null;
  listeners: Set<() => void>;
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function estimateCallWriteMs(call: BoardToolCall): number {
  if (call.tool === "write_text" || call.tool === "write_note") {
    return estimateItemWriteMs({ kind: "text", text: String(call.args.text ?? "") });
  }
  if (call.tool === "write_math") {
    return estimateItemWriteMs({ kind: "math", latex: String(call.args.latex ?? "") });
  }
  if (call.tool === "draw_shape" || call.tool === "draw_arrow") {
    return estimateItemWriteMs({
      kind: "shape",
      x1: Number(call.args.x1 ?? call.args.x ?? 0),
      y1: Number(call.args.y1 ?? call.args.y ?? 0),
      x2: Number(call.args.x2 ?? 200),
      y2: Number(call.args.y2 ?? 80),
    });
  }
  if (call.tool === "draw_path") {
    return estimateItemWriteMs({
      kind: "path",
      points: Array.isArray(call.args.points) ? (call.args.points as [number, number][]) : undefined,
    });
  }
  return 180;
}

/**
 * Human handwriting bounds for one board item, in ms at 1x speed.
 * A teacher's pen never dashes off a long line in half a second, and never crawls over three
 * characters for ten seconds. The voice decides the pace inside these bounds.
 */
export function humanPenBoundsMs(call: BoardToolCall): { min: number; max: number } | null {
  if (call.tool === "write_text" || call.tool === "write_note") {
    const chars = String(call.args.text ?? "").replace(/\s+/g, "").length;
    return { min: 420 + chars * 70, max: 900 + chars * 190 };
  }
  if (call.tool === "write_math") {
    const visible = String(call.args.latex ?? "")
      .replace(/\\(?:text|mathrm|mathbf|operatorname)\{([^}]*)\}/g, "$1")
      .replace(/\\[a-zA-Z]+/g, "X")
      .replace(/[{}^_\s]/g, "").length;
    return { min: 600 + visible * 110, max: 1200 + visible * 260 };
  }
  return null; // shapes, arrows and paths keep their own timing
}

/** Split explicit multi-bullet (`\n`) notes cleanly while preserving intact single-sentence line wrapping. */
function expandLineCalls(calls: BoardToolCall[]): BoardToolCall[] {
  const expanded: BoardToolCall[] = [];
  for (const call of calls) {
    if (call.tool !== "write_note") {
      expanded.push(call);
      continue;
    }
    const rawText = String(call.args.text ?? "");
    const explicitLines = rawText
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    if (explicitLines.length <= 1) {
      expanded.push(call);
      continue;
    }
    const x = Number(call.args.x ?? 76);
    let curY = Number(call.args.y ?? 96);
    const size = Number(call.args.size ?? 24);
    const bold = Boolean(call.args.bold ?? false);
    const maxW = Number(call.args.maxWidth ?? 670);
    const availW = Math.min(maxW, Math.max(180, BOARD_W - x - 36));
    const lh = size * 1.25;

    for (const line of explicitLines) {
      const wrappedCount = Math.max(1, wrapNoteLines(line, size, bold, availW).split("\n").length);
      expanded.push({
        tool: "write_note",
        args: {
          ...call.args,
          text: line,
          y: Math.round(curY * 10) / 10,
        },
      });
      curY += wrappedCount * lh + 6;
    }
  }
  return expanded;
}

/** Convert a board text/math call into clean spoken phrasing so split sub-beats read aloud naturally. */
function callToSpokenPhrase(call: BoardToolCall): string {
  if (call.tool === "write_text" || call.tool === "write_note") {
    return String(call.args.text ?? "")
      .replace(/^[•\-–—*]+\s*/, "")
      .replace(/\s*->\s*/g, " gives ")
      .replace(/\s+/g, " ")
      .trim();
  }
  if (call.tool === "write_math") {
    return String(call.args.latex ?? "")
      .replace(/\\(?:text|mathrm|mathbf|operatorname)\{([^}]*)\}/g, "$1")
      .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, "$1 over $2")
      .replace(/\\sqrt\{([^{}]+)\}/g, "square root of $1")
      .replace(/\\nabla/g, "gradient of ")
      .replace(/\\theta/g, "theta")
      .replace(/\\alpha/g, "alpha")
      .replace(/\\beta/g, "beta")
      .replace(/\^2/g, " squared")
      .replace(/\^3/g, " cubed")
      .replace(/=/g, " equals ")
      .replace(/\+/g, " plus ")
      .replace(/-/g, " minus ")
      .replace(/\\[a-zA-Z]+/g, " ")
      .replace(/[{}^_]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }
  return "";
}

/** Break any multi-line note or multi-concept step into sequential audio+stroke beats (preserving diagrams together). */
function expandStepForSync(step: BoardAgentStep): BoardAgentStep[] {
  const expandedCalls = expandLineCalls(step.tool_calls);
  if (expandedCalls.length <= 1) {
    return [{ ...step, tool_calls: expandedCalls }];
  }

  const shapeCount = expandedCalls.filter(
    (c) => c.tool === "draw_shape" || c.tool === "draw_arrow" || c.tool === "draw_path"
  ).length;
  // Cohesive visual diagrams/plots (multiple shapes/arrows/paths) stay grouped under the step narration
  if (shapeCount >= 2 && expandedCalls.some((c) => c.tool === "draw_arrow" || c.tool === "draw_path")) {
    return [{ ...step, tool_calls: expandedCalls }];
  }

  const units: BoardToolCall[][] = [];
  for (const call of expandedCalls) {
    const isContent = call.tool === "write_text" || call.tool === "write_note" || call.tool === "write_math";
    if (isContent || units.length === 0) {
      units.push([call]);
    } else {
      // Attach trailing underline/border rect onto the content item it decorates
      units[units.length - 1].push(call);
    }
  }

  // Never leave a short heading + underline stranded alone on Beat 1 when a note/formula follows
  const normalizedUnits =
    units.length >= 2 &&
    units[0][0]?.tool === "write_text" &&
    String(units[0][0].args.text ?? "").length <= 75 &&
    units[1].some((c) => c.tool === "write_note" || c.tool === "write_math" || c.tool === "write_text")
      ? [units[0].concat(units[1]), ...units.slice(2)]
      : units;

  if (normalizedUnits.length <= 1) {
    return [{ ...step, tool_calls: expandedCalls }];
  }

  return normalizedUnits.map((unitCalls, idx) => {
    if (idx === 0) {
      return { ...step, tool_calls: unitCalls };
    }
    const contentCall = unitCalls.find(
      (c) => c.tool === "write_text" || c.tool === "write_note" || c.tool === "write_math"
    );
    const spoken = contentCall ? callToSpokenPhrase(contentCall) : "";
    return {
      ...step,
      title: spoken ? spoken.slice(0, 80) : step.title,
      narration: spoken || step.narration,
      tool_calls: unitCalls,
    };
  });
}

function readBoardSnapshot(): { items: Array<Record<string, unknown>>; bottomY: number } {
  if (typeof window === "undefined" || !window.eduBoard) {
    return { items: [], bottomY: 96 };
  }
  const snap = window.eduBoard.run("list_ink");
  const rawItems = (snap?.items ?? []) as unknown as Array<Record<string, unknown>>;
  let bottomY = 96;
  for (const item of rawItems) {
    const b = item.bounds as { bottom?: number } | undefined;
    if (b && typeof b.bottom === "number" && b.bottom + 56 > bottomY) {
      bottomY = Math.round(b.bottom + 56);
    }
  }
  return { items: rawItems, bottomY };
}

let transcriptSeq = 0;
function nextTranscriptId(): string {
  transcriptSeq += 1;
  return `tr-${transcriptSeq}`;
}

export function useBoardAgent(): BoardAgentState {
  const [isStreaming, setIsStreaming] = useState(false);
  const [isWriting, setIsWriting] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [waitingForNext, setWaitingForNext] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [fastForwardActive, setFastForwardActive] = useState(false);
  const [autoWrite, setAutoWriteState] = useState(true);
  const [voiceEnabled, setVoiceEnabledState] = useState(true);
  const [playbackSpeed, setPlaybackSpeedState] = useState(1);
  const [lectureActive, setLectureActiveState] = useState(false);
  const [lectureTopic, setLectureTopic] = useState("");
  const [currentPartNumber, setCurrentPartNumber] = useState(0);
  const [lectureSections, setLectureSections] = useState<LectureSectionSummary[]>([]);
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [currentStep, setCurrentStep] = useState<BoardAgentStep | null>(null);
  const [stepsReceived, setStepsReceived] = useState<BoardAgentStep[]>([]);
  const [stepsExecutedCount, setStepsExecutedCount] = useState(0);
  const [lastToolLog, setLastToolLog] = useState<string[]>([]);
  const [sectionFocusY, setSectionFocusY] = useState<number | null>(null);

  const mouthEnergyRef = useRef<number>(0.05);
  const abortRef = useRef<AbortController | null>(null);
  const prefetchAbortRef = useRef<AbortController | null>(null);
  const speechHandleRef = useRef<SpeechHandle | null>(null);
  const queueRef = useRef<Array<{ step: BoardAgentStep; partNumber?: number }>>([]);
  const streamDoneRef = useRef<boolean>(false);
  const runningLoopRef = useRef<boolean>(false);
  const cancelRunRef = useRef<boolean>(false);
  const fastForwardRef = useRef<boolean>(false);
  const pausedRef = useRef<boolean>(false);
  const autoWriteRef = useRef<boolean>(true);
  const voiceEnabledRef = useRef<boolean>(true);
  const speedRef = useRef<number>(1);
  const teachingStyleRef = useRef<string>("patient");
  const voiceRef = useRef<string>("en-US-AndrewNeural");
  const nextStepResolveRef = useRef<(() => void) | null>(null);
  const resumeResolveRef = useRef<(() => void) | null>(null);
  const playbackDoneResolveRef = useRef<(() => void) | null>(null);
  const activeLoopPromiseRef = useRef<Promise<void> | null>(null);
  const historyRef = useRef<Array<{ role: string; content: string }>>([]);

  // Continuous 1-board lecture state refs
  const sessionIdRef = useRef<number>(0);
  const lectureActiveRef = useRef<boolean>(false);
  const lectureOptsRef = useRef<ContinuousLectureOptions | null>(null);
  const currentPartRef = useRef<number>(0);
  const latestNextSubtopicRef = useRef<string>("");
  const latestCursorYRef = useRef<number>(96);
  const prefetchedPartRef = useRef<InFlightPart | null>(null);
  const pendingSummaryRef = useRef<string>("");

  const stopSpeech = useCallback(() => {
    speechHandleRef.current?.cancel();
    speechHandleRef.current = null;
    mouthEnergyRef.current = 0.05;
    setIsSpeaking(false);
  }, []);

  const speakNarration = useCallback(
    (
      text: string
    ): {
      done: Promise<void>;
      started: Promise<SpeechStartMeta>;
      getElapsedMs: () => number;
      getDurationMs: () => number;
      isFinished: () => boolean;
    } => {
      if (!text.trim() || !voiceEnabledRef.current || fastForwardRef.current) {
        return {
          done: Promise.resolve(),
          started: Promise.resolve({ wordCues: [], durationMs: 0, mode: "silent" }),
          getElapsedMs: () => 0,
          getDurationMs: () => 0,
          isFinished: () => true,
        };
      }
      stopSpeech();
      let finished = false;
      const handle = startTutorSpeech(text, {
        speed: speedRef.current,
        voice: voiceRef.current,
        muted: !voiceEnabledRef.current,
        onEnergy: (e) => {
          mouthEnergyRef.current = e;
        },
        onSpeakingChange: setIsSpeaking,
      });
      speechHandleRef.current = handle;
      const done = handle.promise.then(() => {
        finished = true;
        if (speechHandleRef.current === handle) speechHandleRef.current = null;
      });
      return {
        done,
        started: handle.started,
        getElapsedMs: handle.getElapsedMs,
        getDurationMs: handle.getDurationMs,
        isFinished: () => finished,
      };
    },
    [stopSpeech]
  );

  const isSessionActive = useCallback((runId: number) => !cancelRunRef.current && sessionIdRef.current === runId, []);

  const waitIfPaused = useCallback(async (runId: number) => {
    if (!pausedRef.current || !isSessionActive(runId) || fastForwardRef.current) return;
    await new Promise<void>((resolve) => {
      resumeResolveRef.current = resolve;
    });
    resumeResolveRef.current = null;
  }, [isSessionActive]);

  const waitForNextClick = useCallback(async (runId: number) => {
    if (autoWriteRef.current || !isSessionActive(runId) || fastForwardRef.current) return;
    setWaitingForNext(true);
    await new Promise<void>((resolve) => {
      nextStepResolveRef.current = resolve;
    });
    nextStepResolveRef.current = null;
    setWaitingForNext(false);
  }, [isSessionActive]);

  const waitResponsiveMs = useCallback(async (totalMs: number, runId: number) => {
    const start = Date.now();
    while (Date.now() - start < totalMs) {
      if (!isSessionActive(runId) || fastForwardRef.current) return;
      if (pausedRef.current) await waitIfPaused(runId);
      if (!isSessionActive(runId)) return;
      await waitMs(Math.min(50, totalMs - (Date.now() - start)));
    }
  }, [isSessionActive, waitIfPaused]);

  const drainPlaybackQueue = useCallback((runSessionId: number): Promise<void> => {
    if (runningLoopRef.current && activeLoopPromiseRef.current) {
      return activeLoopPromiseRef.current;
    }
    runningLoopRef.current = true;
    setIsWriting(true);

    let runPromise: Promise<void> | null = null;
    runPromise = (async () => {
      try {
        while (isSessionActive(runSessionId)) {
          const entry = queueRef.current.shift();
          if (!entry) {
            if (streamDoneRef.current) break;
            await waitMs(45);
            continue;
          }

          const { step: nextStep, partNumber } = entry;
          await waitIfPaused(runSessionId);
          if (!isSessionActive(runSessionId)) break;

          setCurrentStep(nextStep);
          if (nextStep.title) {
            setStatusMessage(partNumber ? `Part ${partNumber}: ${nextStep.title}` : `Writing: ${nextStep.title}`);
          }
          if (nextStep.narration || nextStep.title) {
            setTranscript((prev) => [
              ...prev.slice(-60),
              {
                id: nextTranscriptId(),
                role: "tutor",
                title: nextStep.title,
                text: nextStep.narration || nextStep.title,
                partNumber,
              },
            ]);
          }

          // Ensure OneNote canvas bridge has mounted before consuming the very first step
          for (let waitIdx = 0; waitIdx < 30 && typeof window !== "undefined" && !window.eduBoard && isSessionActive(runSessionId); waitIdx++) {
            await waitMs(50);
          }

          // Pre-warm up to the next 2 queued steps' TTS audio & metadata sequentially via 2-slot queue
          if (voiceEnabledRef.current && !fastForwardRef.current) {
            for (const upcoming of queueRef.current.slice(0, 2)) {
              if (upcoming.step.narration) {
                preloadTutorSpeech(upcoming.step.narration, speedRef.current, voiceRef.current);
              }
            }
          }

          const toolCalls = nextStep.tool_calls;
          const narration = nextStep.narration || "";
          const speech = speakNarration(narration);

          // Wait until real audio playback begins (0ms if prefetched; 2.1s cap so cold TTS still catches Step 1)
          let startMeta: SpeechStartMeta = { wordCues: [], durationMs: 0, mode: "silent" };
          if (narration.trim() && voiceEnabledRef.current && !fastForwardRef.current && isSessionActive(runSessionId)) {
            startMeta = await Promise.race([
              speech.started,
              waitMs(2100).then((): SpeechStartMeta => ({ wordCues: [], durationMs: 0, mode: "silent" })),
            ]);
          }
          if (!isSessionActive(runSessionId)) {
            stopSpeech();
            break;
          }

          const speed = Math.max(0.6, speedRef.current);
          const hasTextOrMath = toolCalls.some(
            (c) => c.tool === "write_text" || c.tool === "write_note" || c.tool === "write_math"
          );
          const isDecor = toolCalls.map(
            (c) =>
              hasTextOrMath &&
              c.tool === "draw_shape" &&
              (c.args.shape === "line" || c.args.shape === "rect")
          );
          const weights = toolCalls.map((c, idx) => {
            const raw = Math.round(estimateCallWriteMs(c) / speed);
            if (isDecor[idx]) {
              return Math.min(620, Math.max(280, raw));
            }
            return Math.max(400, raw);
          });
          const initialDurationMs = startMeta.durationMs;

          for (let i = 0; i < toolCalls.length; i++) {
            const call = toolCalls[i];
            await waitIfPaused(runSessionId);
            if (!isSessionActive(runSessionId)) break;

            const liveAudioDur = initialDurationMs > 0 ? initialDurationMs : speech.getDurationMs();
            const remainingWeight = weights.slice(i).reduce((a, b) => a + b, 0) || weights[i] || 1;
            let drawMs: number;
            if (fastForwardRef.current) {
              drawMs = 80;
            } else if (isDecor[i]) {
              drawMs = Math.min(680, weights[i]);
            } else if (liveAudioDur > 0 && !speech.isFinished()) {
              const remainingAudio = Math.max(500, Math.round(liveAudioDur * 0.97) - speech.getElapsedMs());
              drawMs = Math.max(550, Math.round((remainingAudio * weights[i]) / remainingWeight));
            } else {
              drawMs = Math.max(550, weights[i]);
            }
            // Keep the pen at a believable handwriting speed whatever the audio length is.
            const pen = fastForwardRef.current || isDecor[i] ? null : humanPenBoundsMs(call);
            if (pen) {
              drawMs = Math.min(Math.round(pen.max / speed), Math.max(Math.round(pen.min / speed), drawMs));
            }

            const totalDurationMs = liveAudioDur;

            const slotStartElapsed = speech.getElapsedMs();
            const bridge = typeof window !== "undefined" ? window.eduBoard : undefined;
            if (bridge) {
              const argsWithClock = fastForwardRef.current
                ? call.args
                : { ...call.args, animateMs: Math.max(550, drawMs - 20) };
              const result = bridge.run(call.tool, argsWithClock);
              setLastToolLog((prev) => [...prev.slice(-14), `${call.tool}: ${result.message}`]);
            }

            if (!fastForwardRef.current) {
              let waitedMs = 0;
              let lastTick = performance.now();
              while (isSessionActive(runSessionId) && !fastForwardRef.current) {
                if (pausedRef.current) {
                  await waitIfPaused(runSessionId);
                  lastTick = performance.now();
                  continue;
                }
                const now = performance.now();
                waitedMs += now - lastTick;
                lastTick = now;

                const elapsedAudio = speech.getElapsedMs() - slotStartElapsed;
                if (waitedMs >= drawMs) break;
                if (!speech.isFinished() && totalDurationMs > 0 && elapsedAudio >= drawMs) break;
                await waitMs(Math.min(35, Math.max(15, drawMs - waitedMs)));
              }
            }
          }

          if (!isSessionActive(runSessionId)) {
            stopSpeech();
            break;
          }

          setStepsExecutedCount((c) => c + 1);

          if (narration.trim() && !fastForwardRef.current && isSessionActive(runSessionId)) {
            await speech.done;
          } else {
            stopSpeech();
          }

          const moreComing = queueRef.current.length > 0 || !streamDoneRef.current;
          if (moreComing && !fastForwardRef.current && isSessionActive(runSessionId)) {
            if (autoWriteRef.current) {
              await waitResponsiveMs(Math.max(140, Math.round(STEP_SETTLE_MS / speedRef.current)), runSessionId);
            } else {
              await waitForNextClick(runSessionId);
            }
          }
        }
      } finally {
        if (activeLoopPromiseRef.current === runPromise) {
          activeLoopPromiseRef.current = null;
        }
        runningLoopRef.current = false;
        setIsWriting(false);
        setWaitingForNext(false);
        if (!cancelRunRef.current && pendingSummaryRef.current) {
          setStatusMessage(pendingSummaryRef.current);
          pendingSummaryRef.current = "";
        }
        playbackDoneResolveRef.current?.();
        playbackDoneResolveRef.current = null;
      }
    })();

    activeLoopPromiseRef.current = runPromise;
    return runPromise;
  }, [isSessionActive, speakNarration, stopSpeech, waitForNextClick, waitIfPaused, waitResponsiveMs]);

  const stop = useCallback(() => {
    sessionIdRef.current += 1;
    cancelRunRef.current = true;
    lectureActiveRef.current = false;
    lectureOptsRef.current = null;
    prefetchedPartRef.current = null;
    setLectureActiveState(false);
    fastForwardRef.current = false;
    setFastForwardActive(false);
    pausedRef.current = false;
    setIsPaused(false);
    setWaitingForNext(false);
    setIsStreaming(false);
    setIsWriting(false);
    abortRef.current?.abort();
    abortRef.current = null;
    prefetchAbortRef.current?.abort();
    prefetchAbortRef.current = null;
    queueRef.current = [];
    streamDoneRef.current = true;
    resumeResolveRef.current?.();
    nextStepResolveRef.current?.();
    playbackDoneResolveRef.current?.();
    resetSpeechPreloadQueue();
    stopSpeech();
    if (typeof window !== "undefined" && window.eduBoard) {
      window.eduBoard.run("complete_animations");
    }
  }, [stopSpeech]);

  useEffect(() => {
    return () => stop();
  }, [stop]);

  const clearTranscript = useCallback(() => {
    setTranscript([]);
  }, []);

  const setAutoWrite = useCallback((next: boolean) => {
    autoWriteRef.current = next;
    setAutoWriteState(next);
    if (next && nextStepResolveRef.current) {
      nextStepResolveRef.current();
    }
  }, []);

  const setVoiceEnabled = useCallback(
    (next: boolean) => {
      voiceEnabledRef.current = next;
      setVoiceEnabledState(next);
      if (!next) stopSpeech();
    },
    [stopSpeech]
  );

  const setPlaybackSpeed = useCallback((next: number) => {
    const clamped = next <= 0.8 ? 0.75 : next >= 2 ? 2 : next >= 1.5 ? 1.5 : 1;
    speedRef.current = clamped;
    setPlaybackSpeedState(clamped);
  }, []);

  const setTeachingStyle = useCallback((slug: string, voice: string) => {
    teachingStyleRef.current = slug;
    if (voice) voiceRef.current = voice;
  }, []);

  const togglePause = useCallback(() => {
    const next = !pausedRef.current;
    pausedRef.current = next;
    setIsPaused(next);
    if (next) stopSpeech();
    else resumeResolveRef.current?.();
  }, [stopSpeech]);

  const nextStep = useCallback(() => {
    if (pausedRef.current) {
      pausedRef.current = false;
      setIsPaused(false);
      resumeResolveRef.current?.();
    }
    nextStepResolveRef.current?.();
  }, []);

  const showAllNow = useCallback(() => {
    fastForwardRef.current = true;
    setFastForwardActive(true);
    pausedRef.current = false;
    setIsPaused(false);
    stopSpeech();
    resumeResolveRef.current?.();
    nextStepResolveRef.current?.();
  }, [stopSpeech]);

  const enqueueStep = useCallback((step: BoardAgentStep, partNumber?: number) => {
    const beats = expandStepForSync(step);
    for (const beat of beats) {
      queueRef.current.push({ step: beat, partNumber });
      // Only pre-warm the first 2 beats on arrival; drainPlaybackQueue warms upcoming beats continuously.
      if (
        queueRef.current.length <= 2 &&
        beat.narration &&
        voiceEnabledRef.current &&
        !fastForwardRef.current
      ) {
        preloadTutorSpeech(beat.narration, speedRef.current, voiceRef.current);
      }
    }
  }, []);

  const buildLecturePartPrompt = useCallback((topic: string, partNumber: number, subtopic: string): string => {
    if (partNumber === 1 && !subtopic) {
      return `Begin a live class on "${topic}" the way a good teacher would. Part 1: the core intuition in everyday words, the key terms defined simply, and a first concrete worked example.`;
    }
    if (subtopic) {
      return `Continue the live class on "${topic}". Part ${partNumber}: ${subtopic}. Teach it below on this same sheet with a clear explanation, a worked example, and a short takeaway.`;
    }
    return `Continue the live class on "${topic}". Part ${partNumber}: move on to the next deeper idea, a tricky case or common mistake, or a summary that ties everything together, below on this same sheet.`;
  }, []);

  const startPartPrefetch = useCallback(
    (partNumber: number, subtopic: string, cursorY: number, mySessionId: number) => {
      const cfg = lectureOptsRef.current;
      if (!cfg || !lectureActiveRef.current || mySessionId !== sessionIdRef.current) return;
      if (partNumber > MAX_LECTURE_PARTS) return;
      if (prefetchedPartRef.current?.partNumber === partNumber) return;

      prefetchAbortRef.current?.abort();
      const controller = new AbortController();
      prefetchAbortRef.current = controller;

      const sectionTitle = subtopic || `Part ${partNumber}`;
      const flight: InFlightPart = {
        partNumber,
        title: sectionTitle,
        steps: [],
        done: false,
        meta: null,
        error: null,
        listeners: new Set(),
      };
      prefetchedPartRef.current = flight;

      setLectureSections((prev) => {
        const filtered = prev.filter((s) => s.partNumber !== partNumber);
        return [...filtered, { partNumber, title: sectionTitle, status: "prefetched" }];
      });

      const notify = () => {
        flight.listeners.forEach((fn) => fn());
      };

      void streamBoardAgent(
        {
          prompt: buildLecturePartPrompt(cfg.topic, partNumber, subtopic),
          board_items: [],
          page_index: cfg.pageIndex,
          level: cfg.level,
          teaching_style: teachingStyleRef.current,

          active_pack_id: cfg.activePackId || null,
          history: historyRef.current.slice(-6),
          verify_math: true,
          cursor_y: Math.max(96, cursorY),
          lecture_mode: true,
          part_number: partNumber,
        },
        {
          signal: controller.signal,
          onStep: (st) => {
            if (mySessionId !== sessionIdRef.current) return;
            flight.steps.push(st);
            if (flight.steps.length === 1 && !subtopic && st.title) {
              flight.title = st.title;
            }
            notify();
          },
          onDone: (meta) => {
            if (mySessionId !== sessionIdRef.current) return;
            flight.meta = meta;
            flight.done = true;
            notify();
          },
          onError: (detail) => {
            if (mySessionId !== sessionIdRef.current) return;
            flight.error = detail;
            flight.done = true;
            notify();
          },
        }
      ).catch((err) => {
        if (mySessionId !== sessionIdRef.current) return;
        flight.error = err instanceof Error ? err.message : "Could not prefetch next lecture part.";
        flight.done = true;
        notify();
      });
    },
    [buildLecturePartPrompt]
  );

  const runLectureLoop = useCallback(
    async (startPart: number, initialSubtopic: string, initialCursorY: number, mySessionId: number) => {
      let partNum = startPart;
      let subtopic = initialSubtopic;
      let cursorY = initialCursorY;

      while (
        partNum <= MAX_LECTURE_PARTS &&
        lectureActiveRef.current &&
        !cancelRunRef.current &&
        mySessionId === sessionIdRef.current
      ) {
        const cfg = lectureOptsRef.current;
        if (!cfg) break;

        currentPartRef.current = partNum;
        setCurrentPartNumber(partNum);
        fastForwardRef.current = false;
        setFastForwardActive(false);
        streamDoneRef.current = false;
        setErrorMessage("");
        if (partNum > 1) {
          cursorY = Math.max(cursorY, readBoardSnapshot().bottomY + 120);
        }
        const sectionY = cursorY > 140 ? cursorY : 96;
        setSectionFocusY(sectionY);

        const partLabel = subtopic || (partNum === 1 ? cfg.topic : `Part ${partNum}`);
        setLectureSections((prev) => {
          const others = prev.filter((s) => s.partNumber !== partNum);
          return [...others, { partNumber: partNum, title: partLabel, status: "writing" as const, startY: sectionY }].sort(
            (a, b) => a.partNumber - b.partNumber
          );
        });
        setStatusMessage(`Lecture Part ${partNum}: ${partLabel}`);

        const playbackPromise = drainPlaybackQueue(mySessionId);
        const existingPrefetch =
          prefetchedPartRef.current?.partNumber === partNum ? prefetchedPartRef.current : null;
        if (existingPrefetch) {
          prefetchedPartRef.current = null;
        }

        let partMeta: BoardAgentDoneMeta | null = null;

        if (existingPrefetch && !existingPrefetch.error) {
          // Consume already-prefetched (or mid-stream) steps with zero inter-part wait!
          setIsStreaming(!existingPrefetch.done);
          let consumed = 0;
          const flushAvailable = () => {
            while (consumed < existingPrefetch.steps.length) {
              const st = existingPrefetch.steps[consumed];
              consumed += 1;
              enqueueStep(st, partNum);
              setStepsReceived((prev) => [...prev, st]);
              setStatusMessage(`Part ${partNum} · Step ${consumed}: ${st.title}`);
            }
          };
          flushAvailable();

          if (!existingPrefetch.done) {
            await new Promise<void>((resolve) => {
              const onUpdate = () => {
                if (mySessionId !== sessionIdRef.current || cancelRunRef.current) {
                  existingPrefetch.listeners.delete(onUpdate);
                  resolve();
                  return;
                }
                flushAvailable();
                if (existingPrefetch.done) {
                  existingPrefetch.listeners.delete(onUpdate);
                  resolve();
                }
              };
              existingPrefetch.listeners.add(onUpdate);
              onUpdate();
            });
          }

          setIsStreaming(false);
          streamDoneRef.current = true;
          partMeta = existingPrefetch.meta;

          if (partMeta && lectureActiveRef.current && mySessionId === sessionIdRef.current) {
            const nextCur = Math.max(cursorY + 220, partMeta.cursorY, readBoardSnapshot().bottomY);
            latestCursorYRef.current = nextCur;
            latestNextSubtopicRef.current = partMeta.nextSubtopic;
            historyRef.current = [
              ...historyRef.current.slice(-5),
              { role: "assistant", content: `Part ${partNum} (${partLabel}): ${partMeta.summary}` },
            ];
            if (partNum < MAX_LECTURE_PARTS) {
              startPartPrefetch(partNum + 1, partMeta.nextSubtopic, nextCur, mySessionId);
            }
          }
          await playbackPromise;
        } else {
          // Stream directly onto the board via SSE
          const controller = new AbortController();
          abortRef.current = controller;
          setIsStreaming(true);
          const snap = readBoardSnapshot();
          const effectiveCursor = Math.max(cursorY, snap.bottomY);

          try {
            let stepCount = 0;
            await streamBoardAgent(
              {
                prompt: buildLecturePartPrompt(cfg.topic, partNum, subtopic),
                board_items: partNum === 1 ? snap.items : snap.items.slice(-28),
                page_index: cfg.pageIndex,
                level: cfg.level,
                teaching_style: teachingStyleRef.current,

                active_pack_id: cfg.activePackId || null,
                history: historyRef.current.slice(-6),
                verify_math: true,
                cursor_y: effectiveCursor,
                lecture_mode: true,
                part_number: partNum,
              },
              {
                signal: controller.signal,
                onStep: (step) => {
                  if (cancelRunRef.current || mySessionId !== sessionIdRef.current) return;
                  stepCount += 1;
                  enqueueStep(step, partNum);
                  setStepsReceived((prev) => [...prev, step]);
                  setStatusMessage(`Part ${partNum} · Step ${stepCount}: ${step.title}`);
                },
                onDone: (meta) => {
                  if (mySessionId !== sessionIdRef.current) return;
                  partMeta = meta;
                  streamDoneRef.current = true;
                  setIsStreaming(false);
                  const nextCur = Math.max(effectiveCursor + 220, meta.cursorY, readBoardSnapshot().bottomY);
                  latestCursorYRef.current = nextCur;
                  latestNextSubtopicRef.current = meta.nextSubtopic;
                  historyRef.current = [
                    ...historyRef.current.slice(-5),
                    { role: "assistant", content: `Part ${partNum} (${partLabel}): ${meta.summary}` },
                  ];
                  // Kick off background prefetch of Part k+1 while Part k is still writing & speaking!
                  if (lectureActiveRef.current && !cancelRunRef.current && partNum < MAX_LECTURE_PARTS) {
                    startPartPrefetch(partNum + 1, meta.nextSubtopic, nextCur, mySessionId);
                  }
                },
                onError: (detail) => {
                  streamDoneRef.current = true;
                  setIsStreaming(false);
                  if (!cancelRunRef.current && mySessionId === sessionIdRef.current) {
                    setErrorMessage(detail);
                  }
                },
              }
            );
          } catch (err) {
            streamDoneRef.current = true;
            setIsStreaming(false);
            if (!cancelRunRef.current && mySessionId === sessionIdRef.current) {
              setErrorMessage(err instanceof Error ? err.message : "Could not stream lecture part.");
            }
          } finally {
            streamDoneRef.current = true;
            await playbackPromise;
          }
        }

        if (cancelRunRef.current || !lectureActiveRef.current || mySessionId !== sessionIdRef.current) break;

        setLectureSections((prev) =>
          prev.map((s) => (s.partNumber === partNum ? { ...s, status: "completed" } : s))
        );

        const resolvedMeta = partMeta as BoardAgentDoneMeta | null;
        if (!resolvedMeta) break;
        if (partNum >= 3 && !resolvedMeta.nextSubtopic.trim()) break;
        cursorY = Math.max(latestCursorYRef.current, readBoardSnapshot().bottomY);
        subtopic = resolvedMeta.nextSubtopic;
        partNum += 1;

        if (partNum <= MAX_LECTURE_PARTS && !autoWriteRef.current) {
          await waitForNextClick(mySessionId);
        }
      }

      if (mySessionId === sessionIdRef.current && lectureActiveRef.current && !cancelRunRef.current) {
        lectureActiveRef.current = false;
        setLectureActiveState(false);
        setStatusMessage(`Completed full lecture on "${lectureOptsRef.current?.topic ?? ""}".`);
      }
    },
    [buildLecturePartPrompt, drainPlaybackQueue, enqueueStep, startPartPrefetch, waitForNextClick]
  );

  const startContinuousLecture = useCallback(
    async (opts: ContinuousLectureOptions) => {
      const topic = opts.topic.trim();
      if (topic.length < 2) return;
      stop();
      const myEntryId = sessionIdRef.current;
      if (activeLoopPromiseRef.current) {
        await activeLoopPromiseRef.current.catch(() => undefined);
        if (sessionIdRef.current !== myEntryId) return;
      }

      const mySessionId = ++sessionIdRef.current;
      cancelRunRef.current = false;
      lectureActiveRef.current = true;
      lectureOptsRef.current = { ...opts, topic };
      autoWriteRef.current = true;
      setAutoWriteState(true);
      setLectureActiveState(true);
      setLectureTopic(topic);
      setCurrentPartNumber(1);
      setLectureSections([]);
      setStepsReceived([]);
      setStepsExecutedCount(0);
      setLastToolLog([]);
      setErrorMessage("");
      pendingSummaryRef.current = "";
      historyRef.current = [];

      setTranscript((prev) => [
        ...prev.slice(-60),
        { id: nextTranscriptId(), role: "student", text: `Live Lecture: ${topic}` },
      ]);

      const snap = readBoardSnapshot();
      const startY = snap.bottomY > 140 ? snap.bottomY + 120 : 96;
      latestCursorYRef.current = startY;
      latestNextSubtopicRef.current = "";

      await runLectureLoop(1, "", startY, mySessionId);
    },
    [runLectureLoop, stop]
  );

  const askAgent = useCallback(
    async (rawPrompt: string, opts: BoardAgentOptions, displayLabel?: string) => {
      const prompt = rawPrompt.trim();
      if (!prompt) return;
      stop();
      const myEntryId = sessionIdRef.current;
      if (activeLoopPromiseRef.current) {
        await activeLoopPromiseRef.current.catch(() => undefined);
        if (sessionIdRef.current !== myEntryId) return;
      }

      const mySessionId = ++sessionIdRef.current;
      cancelRunRef.current = false;
      fastForwardRef.current = false;
      setFastForwardActive(false);
      pausedRef.current = false;
      streamDoneRef.current = false;
      queueRef.current = [];
      setIsPaused(false);
      setErrorMessage("");
      setStatusMessage("Ashwin is reading your question & thinking…");
      setStepsReceived([]);
      setStepsExecutedCount(0);
      setLastToolLog([]);
      setCurrentStep(null);
      pendingSummaryRef.current = "";
      setIsStreaming(true);

      setTranscript((prev) => [
        ...prev.slice(-60),
        { id: nextTranscriptId(), role: "student", text: displayLabel || prompt },
      ]);

      const snap = readBoardSnapshot();
      const startY = snap.bottomY > 140 ? snap.bottomY + 120 : 96;
      setSectionFocusY(startY);
      const controller = new AbortController();
      abortRef.current = controller;
      const playbackPromise = drainPlaybackQueue(mySessionId);

      try {
        let stepCount = 0;
        await streamBoardAgent(
          {
            prompt,
            board_items: snap.items,
            page_index: opts.pageIndex,
            level: opts.level,
            teaching_style: teachingStyleRef.current,

            active_pack_id: opts.activePackId || null,
            history: historyRef.current.slice(-6),
            verify_math: true,
            cursor_y: startY,
          },
          {
            signal: controller.signal,
            onStep: (step) => {
              if (cancelRunRef.current || mySessionId !== sessionIdRef.current) return;
              stepCount += 1;
              enqueueStep(step);
              setStepsReceived((prev) => [...prev, step]);
              if (stepCount === 1 && !runningLoopRef.current) {
                setStatusMessage(`Preparing Step 1: ${step.title}`);
              }
            },
            onDone: (meta) => {
              if (mySessionId !== sessionIdRef.current) return;
              streamDoneRef.current = true;
              setIsStreaming(false);
              latestCursorYRef.current = Math.max(snap.bottomY, meta.cursorY);
              if (!cancelRunRef.current) {
                if (runningLoopRef.current || queueRef.current.length > 0) {
                  pendingSummaryRef.current = meta.summary;
                } else {
                  setStatusMessage(meta.summary);
                }
                historyRef.current = [
                  ...historyRef.current.slice(-4),
                  { role: "user", content: displayLabel || prompt },
                  { role: "assistant", content: meta.summary },
                ];
              }
            },
            onError: (detail) => {
              streamDoneRef.current = true;
              setIsStreaming(false);
              if (!cancelRunRef.current && mySessionId === sessionIdRef.current) {
                setErrorMessage(detail);
                setStatusMessage("");
              }
            },
          }
        );
      } catch (err) {
        streamDoneRef.current = true;
        setIsStreaming(false);
        if (!cancelRunRef.current && mySessionId === sessionIdRef.current) {
          setErrorMessage(err instanceof Error ? err.message : "Could not reach AI board agent.");
          setStatusMessage("");
        }
      } finally {
        streamDoneRef.current = true;
        await playbackPromise;
      }
    },
    [drainPlaybackQueue, enqueueStep, stop]
  );

  const interruptOrAsk = useCallback(
    async (rawQuestion: string, opts: BoardAgentOptions) => {
      const question = rawQuestion.trim();
      if (!question) return;

      // Stop any active lecture and answer only the student's question cleanly on the board.
      if (lectureActiveRef.current && lectureOptsRef.current) {
        const topic = lectureOptsRef.current.topic;
        await askAgent(
          `Student asked during "${topic}": "${question}". Answer ONLY this question clearly and concisely by hand on the board.`,
          opts,
          question
        );
        return;
      }

      await askAgent(question, opts);
    },
    [askAgent]
  );

  // Clear, then set on the next frame, so the board scrolls even when the same part is picked twice.
  const jumpToSection = useCallback((y: number) => {
    setSectionFocusY(null);
    requestAnimationFrame(() => setSectionFocusY(y));
  }, []);

  return {
    isStreaming,
    isWriting,
    isPaused,
    waitingForNext,
    isSpeaking,
    fastForwardActive,
    autoWrite,
    voiceEnabled,
    playbackSpeed,
    lectureActive,
    lectureTopic,
    currentPartNumber,
    lectureSections,
    transcript,
    statusMessage,
    errorMessage,
    currentStep,
    stepsReceived,
    stepsExecutedCount,
    lastToolLog,
    sectionFocusY,
    jumpToSection,
    mouthEnergyRef,
    askAgent,
    startContinuousLecture,
    interruptOrAsk,
    clearTranscript,
    setAutoWrite,
    setVoiceEnabled,
    setPlaybackSpeed,
    setTeachingStyle,
    togglePause,
    nextStep,
    showAllNow,
    stop,
  };
}
