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
import { reviewFlashcardApi } from "@/lib/api";
import {
  BoardAgentDoneMeta,
  BoardAgentStep,
  BoardToolCall,
  ExplainLevel,
  PartCheckpointResponse,
  PartFlashcard,
  evaluatePartMastery,
  fetchPartCheckpoint,
  streamBoardAgent,
} from "@/lib/explainApi";
import type { ActivePartCheckpoint } from "@/components/onenote/PartMasteryPanel";
import {
  SpeechHandle,
  SpeechStartMeta,
  preloadTutorSpeech,
  resetSpeechPreloadQueue,
  startTutorSpeech,
} from "@/lib/speechPlayer";

const STEP_SETTLE_MS = 650;
const MAX_LECTURE_PARTS = 60;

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
  flashcards: PartFlashcard[];
  masteredCardIds: string[];
  activeCheckpoint: ActivePartCheckpoint | null;
  generatingCheckpoint: boolean;
  agentThinkingNote: string;
  jumpToSection: (y: number) => void;
  toggleCardMastered: (cardId: string) => void;
  submitCheckpointAnswer: (answer: string, opts: BoardAgentOptions) => Promise<void>;
  requestSimplerRemediation: (opts: BoardAgentOptions) => Promise<void>;
  continueToNextPart: (opts: BoardAgentOptions) => void;
  mouthEnergyRef: React.MutableRefObject<number>;
  askAgent: (prompt: string, opts: BoardAgentOptions, displayLabel?: string) => Promise<void>;
  startContinuousLecture: (opts: ContinuousLectureOptions) => Promise<void>;
  interruptOrAsk: (prompt: string, opts: BoardAgentOptions) => Promise<void>;
  clearTranscript: () => void;
  setAutoWrite: (next: boolean) => void;
  setVoiceEnabled: (next: boolean) => void;
  setPlaybackSpeed: (next: number) => void;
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

/** Keep each teacher step cohesive with its rich spoken narration (only split explicit multiline note lines vertically so board layout stays crisp, without discarding or repeating narration). */
function expandStepForSync(step: BoardAgentStep): BoardAgentStep[] {
  const expandedCalls = expandLineCalls(step.tool_calls);
  const fallbackNarration =
    step.narration && step.narration.trim()
      ? step.narration
      : expandedCalls
          .map(callToSpokenPhrase)
          .filter(Boolean)
          .join(". ");
  return [{ ...step, narration: fallbackNarration, tool_calls: expandedCalls }];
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

function extractStepNotes(steps: BoardAgentStep[]): string[] {
  return steps.slice(0, 10).map((s) => {
    const snippets = s.tool_calls
      .filter((c) => c.tool === "write_note" || c.tool === "write_text" || c.tool === "write_math")
      .map((c) => String(c.args.text ?? c.args.latex ?? "").trim())
      .filter(Boolean)
      .slice(0, 3)
      .join(" | ");
    return `${s.title}: ${snippets || s.narration}`.slice(0, 240);
  });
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
  const [flashcards, setFlashcards] = useState<PartFlashcard[]>([]);
  const [masteredCardIds, setMasteredCardIds] = useState<string[]>([]);
  const [activeCheckpoint, setActiveCheckpoint] = useState<ActivePartCheckpoint | null>(null);
  const [generatingCheckpoint, setGeneratingCheckpoint] = useState(false);
  const [agentThinkingNote, setAgentThinkingNote] = useState("");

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
  const masteryGateResolveRef = useRef<(() => void) | null>(null);
  const activeCheckpointRef = useRef<ActivePartCheckpoint | null>(null);

  const updateActiveCheckpoint = useCallback((next: ActivePartCheckpoint | null) => {
    activeCheckpointRef.current = next;
    setActiveCheckpoint(next);
  }, []);

  const mergePartFlashcards = useCallback((incoming: PartFlashcard[]) => {
    if (!incoming.length) return;
    setFlashcards((prev) => {
      const incomingPart = incoming[0].part_number;
      const kept = prev.filter((c) => c.part_number !== incomingPart);
      return [...kept, ...incoming];
    });
  }, []);

  const toggleCardMastered = useCallback((cardId: string) => {
    setMasteredCardIds((prev) => {
      const willBeMastered = !prev.includes(cardId);
      if (cardId.startsWith("card_")) {
        void reviewFlashcardApi(cardId, willBeMastered ? 4 : 1).catch(() => undefined);
      }
      return willBeMastered ? [...prev, cardId] : prev.filter((x) => x !== cardId);
    });
  }, []);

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
        voice: "en-US-AndrewNeural",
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
                preloadTutorSpeech(upcoming.step.narration, speedRef.current, "en-US-AndrewNeural");
              }
            }
          }

          const toolCalls = nextStep.tool_calls;
          const narration = nextStep.narration || "";
          const speech = speakNarration(narration);

          // Wait until real audio playback genuinely begins first (up to 7.5s for cold TTS) so Ashwin ALWAYS speaks in sync with his pen!
          let startMeta: SpeechStartMeta = { wordCues: [], durationMs: 0, mode: "silent" };
          if (narration.trim() && voiceEnabledRef.current && !fastForwardRef.current && isSessionActive(runSessionId)) {
            startMeta = await Promise.race([
              speech.started,
              waitMs(7500).then((): SpeechStartMeta => ({ wordCues: [], durationMs: 0, mode: "silent" })),
            ]);
            // Natural teacher lead-in: voice begins speaking 120ms before pen touches paper
            if (startMeta.mode !== "silent" && isSessionActive(runSessionId) && !fastForwardRef.current) {
              await waitMs(120);
            }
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
          // Proportionally distribute pen writing across the ACTUAL spoken audio duration so pen & voice stay locked together!
          const naturalCallMs = toolCalls.map((c, idx) => {
            if (isDecor[idx]) {
              return Math.round((c.args.shape === "line" ? 420 : 620) / speed);
            }
            if (c.tool === "draw_shape") {
              return Math.round((c.args.shape === "line" ? 750 : 1250) / speed);
            }
            if (c.tool === "draw_arrow" || c.tool === "draw_path") {
              return Math.round(Math.max(850, Math.min(2200, estimateCallWriteMs(c) * 0.9)) / speed);
            }
            if (c.tool === "write_text" || c.tool === "write_note") {
              const chars = String(c.args.text ?? "").replace(/\s+/g, "").length;
              return Math.round(Math.max(1100, Math.min(6800, chars * 82)) / speed);
            }
            if (c.tool === "write_math") {
              const vis = String(c.args.latex ?? "").replace(/\\[a-zA-Z]+/g, "X").replace(/[{}^_\s]/g, "").length;
              return Math.round(Math.max(1400, Math.min(6200, vis * 115 + 500)) / speed);
            }
            return Math.round(Math.max(800, Math.min(2400, estimateCallWriteMs(c))) / speed);
          });
          const weights = naturalCallMs.map((ms, idx) => (isDecor[idx] ? Math.max(180, Math.round(ms * 0.45)) : Math.max(320, ms)));
          const initialDurationMs = startMeta.durationMs;

          for (let i = 0; i < toolCalls.length; i++) {
            const call = toolCalls[i];
            await waitIfPaused(runSessionId);
            if (!isSessionActive(runSessionId)) break;

            const liveAudioDur = speech.getDurationMs() > 0 ? speech.getDurationMs() : initialDurationMs;
            const remainingWeight = weights.slice(i).reduce((a, b) => a + b, 0) || weights[i] || 1;
            const minReadableMs = Math.round((isDecor[i] ? 260 : 650) / speed);
            let drawMs: number;
            if (fastForwardRef.current) {
              drawMs = 80;
            } else if (liveAudioDur > 0 && !speech.isFinished()) {
              // Target finishing the last pen stroke at ~92% of the spoken narration so voice & handwriting conclude together
              const targetEndMs = Math.round(liveAudioDur * 0.92);
              const remainingAudio = Math.max(minReadableMs, targetEndMs - speech.getElapsedMs());
              const audioShare = Math.round((remainingAudio * weights[i]) / remainingWeight);
              drawMs = isDecor[i]
                ? Math.min(naturalCallMs[i], Math.max(minReadableMs, audioShare))
                : Math.max(minReadableMs, Math.min(Math.round(naturalCallMs[i] * 1.85), audioShare));
            } else {
              drawMs = naturalCallMs[i];
            }

            const slotStartElapsed = speech.getElapsedMs();
            const bridge = typeof window !== "undefined" ? window.eduBoard : undefined;
            if (bridge) {
              const argsWithClock = fastForwardRef.current
                ? call.args
                : { ...call.args, animateMs: Math.max(240, drawMs - 25) };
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
                // Wait for the visual pen stroke to actually finish (`waitedMs >= drawMs`), allowing at most a tiny 60ms audio trim so strokes never overlap in OneNoteBoard's queue
                if (waitedMs >= drawMs) break;
                if (!speech.isFinished() && liveAudioDur > 0 && elapsedAudio >= drawMs && waitedMs >= drawMs - 60) break;
                await waitMs(Math.min(30, Math.max(14, drawMs - waitedMs)));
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
    masteryGateResolveRef.current?.();
    masteryGateResolveRef.current = null;
    setGeneratingCheckpoint(false);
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
        preloadTutorSpeech(beat.narration, speedRef.current, "en-US-AndrewNeural");
      }
    }
  }, []);

  const buildLecturePartPrompt = useCallback(
    (topic: string, partNumber: number, subtopic: string, hasPack?: boolean): string => {
      if (hasPack) {
        return `Teach Part ${partNumber}${subtopic ? ` (${subtopic})` : ""} of the uploaded PDF/slides "${topic}" slide by slide in exact order. Do NOT give vague 1-sentence summaries: unpack every single term, session capability, execution trace step, diagram node, and line of code on each slide in 5–8 thorough, simple everyday-English sentences with a concrete real-world example, while writing clear self-contained bullets, verbatim code/traces, and connected diagrams compactly on the board.`;
      }
      if (partNumber === 1 && !subtopic) {
        return `Begin a comprehensive, crystal-clear live handwritten OneNote lecture on "${topic}". Teach Part 1 step by step with crisp slide-grade clarity and deep plain-English explanation (5–8 spoken sentences per step unpacking every term with a concrete real-world example): clear self-contained bullets, a concrete execution trace or real code/equation (never fake math!), a clean connected diagram where helpful, and practical takeaways.`;
      }
      if (subtopic) {
        return `Continue the live lecture on "${topic}" — Part ${partNumber}: ${subtopic}. Teach every point step by step right below on this same OneNote sheet with crisp self-contained bullets, concrete examples/code/traces, and 5–8 thorough plain-English spoken sentences per step.`;
      }
      return `Continue the live lecture on "${topic}" — Part ${partNumber}: advance naturally to the next deeper mechanism, concrete worked trace/example, failure modes, and practical synthesis right below on this same OneNote sheet in thorough plain-English detail.`;
    },
    []
  );

  const waitForMasteryGate = useCallback(async (mySessionId: number) => {
    if (cancelRunRef.current || mySessionId !== sessionIdRef.current) return;
    await new Promise<void>((resolve) => {
      masteryGateResolveRef.current = resolve;
    });
    masteryGateResolveRef.current = null;
  }, []);

  /** Stream a doubt explanation or targeted remediation onto the board WITHOUT destroying the active Part / Lecture state. */
  const streamInlineSection = useCallback(
    async (promptText: string, opts: BoardAgentOptions, displayStudentText?: string): Promise<void> => {
      abortRef.current?.abort();
      abortRef.current = null;
      queueRef.current = [];
      streamDoneRef.current = true;
      pausedRef.current = false;
      setIsPaused(false);
      fastForwardRef.current = false;
      setFastForwardActive(false);
      stopSpeech();
      resumeResolveRef.current?.();
      nextStepResolveRef.current?.();
      if (activeLoopPromiseRef.current) {
        await activeLoopPromiseRef.current.catch(() => undefined);
      }

      const activeRunId = sessionIdRef.current;
      cancelRunRef.current = false;
      streamDoneRef.current = false;
      setIsStreaming(true);

      if (displayStudentText) {
        setTranscript((prev) => [...prev.slice(-60), { id: nextTranscriptId(), role: "student", text: displayStudentText }]);
      }

      const snap = readBoardSnapshot();
      const startY = snap.bottomY > 140 ? snap.bottomY + 110 : 96;
      setSectionFocusY(startY);
      const controller = new AbortController();
      abortRef.current = controller;
      const playbackPromise = drainPlaybackQueue(activeRunId);

      try {
        await streamBoardAgent(
          {
            prompt: promptText,
            board_items: snap.items.slice(-28),
            page_index: opts.pageIndex,
            level: opts.level,
            active_pack_id: opts.activePackId || null,
            history: historyRef.current.slice(-6),
            verify_math: true,
            cursor_y: startY,
          },
          {
            signal: controller.signal,
            onStep: (step) => {
              if (cancelRunRef.current || activeRunId !== sessionIdRef.current) return;
              enqueueStep(step, currentPartRef.current || undefined);
              setStepsReceived((prev) => [...prev, step]);
            },
            onDone: (meta) => {
              if (activeRunId !== sessionIdRef.current) return;
              streamDoneRef.current = true;
              setIsStreaming(false);
              latestCursorYRef.current = Math.max(latestCursorYRef.current, snap.bottomY, meta.cursorY);
              historyRef.current = [
                ...historyRef.current.slice(-5),
                { role: "assistant", content: meta.summary },
              ];
            },
            onError: (detail) => {
              streamDoneRef.current = true;
              setIsStreaming(false);
              setErrorMessage(detail);
            },
          }
        );
      } catch (err) {
        streamDoneRef.current = true;
        setIsStreaming(false);
        if (!cancelRunRef.current) {
          setErrorMessage(err instanceof Error ? err.message : "Could not write clarification on the board.");
        }
      } finally {
        streamDoneRef.current = true;
        await playbackPromise;
      }
    },
    [drainPlaybackQueue, enqueueStep, stopSpeech]
  );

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
          prompt: buildLecturePartPrompt(cfg.topic, partNumber, subtopic, Boolean(cfg.activePackId)),
          board_items: [],
          page_index: cfg.pageIndex,
          level: cfg.level,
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
        updateActiveCheckpoint(null);
        setAgentThinkingNote(`Teaching Part ${partNum} (${partLabel}) in full detail on the board…`);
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
        const partStepsCollected: BoardAgentStep[] = [];
        const checkpointHolder: { promise: Promise<PartCheckpointResponse | null> | null } = { promise: null };

        const kickOffCheckpoint = (meta: BoardAgentDoneMeta) => {
          setGeneratingCheckpoint(true);
          setAgentThinkingNote(`Synthesizing & saving Part ${partNum} flashcards, weekly goals & mastery test…`);
          checkpointHolder.promise = fetchPartCheckpoint({
            topic: cfg.topic,
            part_number: partNum,
            part_title: partLabel,
            level: cfg.level,
            summary: meta.summary,
            step_notes: extractStepNotes(partStepsCollected),
            next_subtopic: meta.nextSubtopic,
            active_pack_id: cfg.activePackId || null,
          })
            .then((cp) => {
              if (mySessionId === sessionIdRef.current && !cancelRunRef.current) {
                mergePartFlashcards(cp.flashcards);
              }
              return cp;
            })
            .catch(() => null)
            .finally(() => {
              if (mySessionId === sessionIdRef.current) setGeneratingCheckpoint(false);
            });
        };

        if (existingPrefetch && !existingPrefetch.error) {
          // Consume already-prefetched (or mid-stream) steps with zero inter-part wait!
          setIsStreaming(!existingPrefetch.done);
          let consumed = 0;
          const flushAvailable = () => {
            while (consumed < existingPrefetch.steps.length) {
              const st = existingPrefetch.steps[consumed];
              consumed += 1;
              partStepsCollected.push(st);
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
            kickOffCheckpoint(partMeta);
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
                prompt: buildLecturePartPrompt(cfg.topic, partNum, subtopic, Boolean(cfg.activePackId)),
                board_items: partNum === 1 ? snap.items : snap.items.slice(-28),
                page_index: cfg.pageIndex,
                level: cfg.level,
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
                  partStepsCollected.push(step);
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
                  kickOffCheckpoint(meta);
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

        // Silently finish saving flashcards & weekly goals in the background without blocking or cluttering the board
        const cp = checkpointHolder.promise ? await checkpointHolder.promise : null;
        const effectiveNextSub = (cp?.next_subtopic || resolvedMeta.nextSubtopic || "").trim();

        if (cancelRunRef.current || !lectureActiveRef.current || mySessionId !== sessionIdRef.current) break;
        if (!effectiveNextSub && (Boolean(cfg.activePackId) || partNum >= 3)) break;
        cursorY = Math.max(latestCursorYRef.current, readBoardSnapshot().bottomY);
        subtopic = effectiveNextSub;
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
    [
      buildLecturePartPrompt,
      drainPlaybackQueue,
      enqueueStep,
      mergePartFlashcards,
      speakNarration,
      startPartPrefetch,
      updateActiveCheckpoint,
      waitForMasteryGate,
      waitForNextClick,
    ]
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
      setFlashcards([]);
      setMasteredCardIds([]);
      updateActiveCheckpoint(null);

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
      const partNum = 1;
      const topicTitle = (displayLabel || prompt).slice(0, 120);
      currentPartRef.current = partNum;
      setCurrentPartNumber(partNum);
      setLectureTopic(topicTitle);
      lectureOptsRef.current = {
        topic: topicTitle,
        pageIndex: opts.pageIndex,
        level: opts.level,
        activePackId: opts.activePackId || null,
      };
      cancelRunRef.current = false;
      fastForwardRef.current = false;
      setFastForwardActive(false);
      pausedRef.current = false;
      streamDoneRef.current = false;
      queueRef.current = [];
      setIsPaused(false);
      setErrorMessage("");
      setStatusMessage("Ashwin is reading your question & planning Part 1 in detail…");
      setAgentThinkingNote(`Teaching Part 1 (${topicTitle}) thoroughly & tracking comprehension…`);
      updateActiveCheckpoint(null);
      setFlashcards([]);
      setMasteredCardIds([]);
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
      const startY = snap.items.length > 0 ? snap.bottomY + 64 : 96;
      setSectionFocusY(startY);
      const controller = new AbortController();
      abortRef.current = controller;
      const playbackPromise = drainPlaybackQueue(mySessionId);
      const collectedSteps: BoardAgentStep[] = [];
      let doneMeta: BoardAgentDoneMeta | null = null;
      const checkpointHolder: { promise: Promise<PartCheckpointResponse | null> | null } = { promise: null };

      try {
        let stepCount = 0;
        await streamBoardAgent(
          {
            prompt,
            board_items: snap.items,
            page_index: opts.pageIndex,
            level: opts.level,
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
              collectedSteps.push(step);
              enqueueStep(step, partNum);
              setStepsReceived((prev) => [...prev, step]);
              if (stepCount === 1 && !runningLoopRef.current) {
                setStatusMessage(`Preparing Step 1: ${step.title}`);
              }
            },
            onDone: (meta) => {
              if (mySessionId !== sessionIdRef.current) return;
              doneMeta = meta;
              streamDoneRef.current = true;
              setIsStreaming(false);
              latestCursorYRef.current = Math.max(snap.bottomY, meta.cursorY);
              latestNextSubtopicRef.current = meta.nextSubtopic;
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
                setGeneratingCheckpoint(true);
                setAgentThinkingNote("Synthesizing & saving Part 1 flashcards, weekly goals & mastery test…");
                checkpointHolder.promise = fetchPartCheckpoint({
                  topic: topicTitle,
                  part_number: 1,
                  part_title: topicTitle,
                  level: opts.level,
                  summary: meta.summary,
                  step_notes: extractStepNotes(collectedSteps),
                  next_subtopic: meta.nextSubtopic,
                  active_pack_id: opts.activePackId || null,
                })
                  .then((cp) => {
                    if (mySessionId === sessionIdRef.current && !cancelRunRef.current) {
                      mergePartFlashcards(cp.flashcards);
                    }
                    return cp;
                  })
                  .catch(() => null)
                  .finally(() => {
                    if (mySessionId === sessionIdRef.current) setGeneratingCheckpoint(false);
                  });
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

      if (!cancelRunRef.current && mySessionId === sessionIdRef.current && doneMeta) {
        const cp = checkpointHolder.promise ? await checkpointHolder.promise : null;
        if (cp && !cancelRunRef.current && mySessionId === sessionIdRef.current) {
          const resolvedMeta = doneMeta as BoardAgentDoneMeta;
          latestNextSubtopicRef.current = (cp.next_subtopic || resolvedMeta.nextSubtopic || "").trim();
          setStatusMessage(cp.saved_records_summary || resolvedMeta.summary);
        }
      }
    },
    [drainPlaybackQueue, enqueueStep, mergePartFlashcards, stop, updateActiveCheckpoint]
  );

  const interruptOrAsk = useCallback(
    async (rawQuestion: string, opts: BoardAgentOptions) => {
      const question = rawQuestion.trim();
      if (!question) return;

      // Asking a question in the chat NEVER creates a new "Part II / Part III" — answer it directly inline right below on the board!
      const activeTopicName = lectureOptsRef.current?.topic || lectureTopic;
      const contextualPrompt =
        activeTopicName && activeTopicName.toLowerCase() !== question.toLowerCase()
          ? `Quick student doubt (while studying "${activeTopicName}"): "${question}". IMPORTANT: Do NOT create a new "Part II" or "Part III" or new lecture chapter! Write a short, direct, highlighted inline note right below at Next Clean Writing Y (e.g. "${question.replace(/\?+$/, "")} means ...") explaining ONLY this exact term/question in simple everyday English (1-2 crisp steps).`
          : question;

      await askAgent(contextualPrompt, opts, question);
    },
    [askAgent, lectureTopic]
  );

  const submitCheckpointAnswer = useCallback(
    async (rawAnswer: string, opts: BoardAgentOptions) => {
      const cp = activeCheckpointRef.current;
      const answer = rawAnswer.trim();
      if (!cp || !answer) return;

      updateActiveCheckpoint({ ...cp, status: "evaluating" });
      setAgentThinkingNote(`Evaluating your Part ${cp.partNumber} explanation…`);
      setTranscript((prev) => [...prev.slice(-60), { id: nextTranscriptId(), role: "student", text: answer, partNumber: cp.partNumber }]);

      try {
        const res = await evaluatePartMastery({
          topic: cp.topic,
          part_number: cp.partNumber,
          part_title: cp.partTitle,
          level: opts.level,
          part_summary: cp.partSummary,
          check_question: cp.checkQuestion,
          student_answer: answer,
          attempt_number: cp.attemptNumber,
        });

        setAgentThinkingNote(res.agent_thought);
        setTranscript((prev) => [
          ...prev.slice(-60),
          { id: nextTranscriptId(), role: "tutor", title: res.understood ? `Part ${cp.partNumber} Mastered` : `Part ${cp.partNumber} Coaching`, text: res.spoken_feedback, partNumber: cp.partNumber },
        ]);

        if (res.understood) {
          updateActiveCheckpoint({
            ...cp,
            status: "mastered",
            lastDiagnosis: res.diagnosis,
            masteryScore: res.mastery_score,
            agentThought: res.agent_thought,
            savedRecordsSummary: res.saved_records_summary || cp.savedRecordsSummary,
          });
          setStatusMessage(`Part ${cp.partNumber} mastered (${res.mastery_score}%)!`);
          const fb = speakNarration(res.spoken_feedback);
          await fb.done;
          // Auto-advance active Continuous Lecture gate once mastered!
          if (masteryGateResolveRef.current) {
            masteryGateResolveRef.current();
          }
          return;
        }

        // Student did NOT fully understand Part k yet -> write targeted visual remediation on the board & re-check!
        updateActiveCheckpoint({
          ...cp,
          status: "remediating",
          lastDiagnosis: res.diagnosis,
          masteryScore: res.mastery_score,
          agentThought: res.agent_thought,
        });
        setStatusMessage(`Re-explaining Part ${cp.partNumber} gap clearly on the board…`);
        const fb = speakNarration(res.spoken_feedback);
        await fb.done;

        if (res.remediation_board_prompt) {
          await streamInlineSection(res.remediation_board_prompt, opts);
        }

        const nextQ = res.follow_up_question || cp.checkQuestion;
        updateActiveCheckpoint({
          ...cp,
          status: "awaiting_answer",
          checkQuestion: nextQ,
          quickOptions: res.follow_up_options.length > 0 ? res.follow_up_options : cp.quickOptions,
          attemptNumber: cp.attemptNumber + 1,
          lastDiagnosis: res.diagnosis,
          masteryScore: res.mastery_score,
          agentThought: `Remediation complete — re-checking Part ${cp.partNumber} understanding (Check #${cp.attemptNumber + 1}).`,
          savedRecordsSummary: res.saved_records_summary || cp.savedRecordsSummary,
        });
        setAgentThinkingNote(`Remediation complete — let's verify Part ${cp.partNumber} clicked now!`);
        setStatusMessage(`Check #${cp.attemptNumber + 1}: Verify Part ${cp.partNumber} understanding.`);
        void speakNarration(nextQ).done;
      } catch (err) {
        updateActiveCheckpoint({ ...cp, status: "awaiting_answer" });
        setErrorMessage(err instanceof Error ? err.message : "Could not evaluate answer.");
      }
    },
    [speakNarration, streamInlineSection, updateActiveCheckpoint]
  );

  const requestSimplerRemediation = useCallback(
    async (opts: BoardAgentOptions) => {
      await submitCheckpointAnswer("I am confused — please re-explain simpler with a visual example", opts);
    },
    [submitCheckpointAnswer]
  );

  const continueToNextPart = useCallback(
    (opts: BoardAgentOptions) => {
      const cp = activeCheckpointRef.current;
      updateActiveCheckpoint(null);
      stopSpeech();
      if (masteryGateResolveRef.current) {
        masteryGateResolveRef.current();
        return;
      }
      // Started from single Explain (Part 1) -> seamlessly transition into Continuous Lecture at Part 2!
      const nextPart = (cp?.partNumber ?? 1) + 1;
      const topic = cp?.topic || lectureOptsRef.current?.topic || lectureTopic;
      const nextSub = cp?.nextSubtopic || latestNextSubtopicRef.current || `Part ${nextPart} Deeper Mechanics`;
      if (!topic) return;

      const mySessionId = ++sessionIdRef.current;
      cancelRunRef.current = false;
      lectureActiveRef.current = true;
      lectureOptsRef.current = {
        topic,
        pageIndex: opts.pageIndex,
        level: opts.level,
        activePackId: opts.activePackId || null,
      };
      autoWriteRef.current = true;
      setAutoWriteState(true);
      setLectureActiveState(true);
      const startY = Math.max(latestCursorYRef.current, readBoardSnapshot().bottomY + 120);
      void runLectureLoop(nextPart, nextSub, startY, mySessionId);
    },
    [lectureTopic, runLectureLoop, stopSpeech, updateActiveCheckpoint]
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
    flashcards,
    masteredCardIds,
    activeCheckpoint,
    generatingCheckpoint,
    agentThinkingNote,
    jumpToSection,
    toggleCardMastered,
    submitCheckpointAnswer,
    requestSimplerRemediation,
    continueToNextPart,
    mouthEnergyRef,
    askAgent,
    startContinuousLecture,
    interruptOrAsk,
    clearTranscript,
    setAutoWrite,
    setVoiceEnabled,
    setPlaybackSpeed,
    togglePause,
    nextStep,
    showAllNow,
    stop,
  };
}
