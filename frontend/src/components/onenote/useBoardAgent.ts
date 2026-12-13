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
import { estimateItemWriteMs } from "@/components/onenote/inkStore";
import {
  BoardAgentDoneMeta,
  BoardAgentStep,
  BoardToolCall,
  ExplainLevel,
  streamBoardAgent,
} from "@/lib/explainApi";
import { SpeechHandle, startTutorSpeech } from "@/lib/speechPlayer";

const STEP_SETTLE_MS = 900;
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
  if (call.tool === "draw_shape" || call.tool === "draw_arrow" || call.tool === "draw_path") {
    return 750;
  }
  return 120;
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
  const nextStepResolveRef = useRef<(() => void) | null>(null);
  const resumeResolveRef = useRef<(() => void) | null>(null);
  const playbackDoneResolveRef = useRef<(() => void) | null>(null);
  const historyRef = useRef<Array<{ role: string; content: string }>>([]);

  // Continuous 1-board lecture state refs
  const sessionIdRef = useRef<number>(0);
  const lectureActiveRef = useRef<boolean>(false);
  const lectureOptsRef = useRef<ContinuousLectureOptions | null>(null);
  const currentPartRef = useRef<number>(0);
  const latestNextSubtopicRef = useRef<string>("");
  const latestCursorYRef = useRef<number>(96);
  const prefetchedPartRef = useRef<InFlightPart | null>(null);

  const stopSpeech = useCallback(() => {
    speechHandleRef.current?.cancel();
    speechHandleRef.current = null;
    mouthEnergyRef.current = 0.05;
    setIsSpeaking(false);
  }, []);

  const speakNarration = useCallback(
    async (text: string): Promise<void> => {
      if (!text.trim() || !voiceEnabledRef.current || fastForwardRef.current) return;
      stopSpeech();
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
      await handle.promise;
      if (speechHandleRef.current === handle) speechHandleRef.current = null;
    },
    [stopSpeech]
  );

  const waitIfPaused = useCallback(async () => {
    if (!pausedRef.current || cancelRunRef.current || fastForwardRef.current) return;
    await new Promise<void>((resolve) => {
      resumeResolveRef.current = resolve;
    });
    resumeResolveRef.current = null;
  }, []);

  const waitForNextClick = useCallback(async () => {
    if (autoWriteRef.current || cancelRunRef.current || fastForwardRef.current) return;
    setWaitingForNext(true);
    await new Promise<void>((resolve) => {
      nextStepResolveRef.current = resolve;
    });
    nextStepResolveRef.current = null;
    setWaitingForNext(false);
  }, []);

  const waitResponsiveMs = useCallback(async (totalMs: number) => {
    const start = Date.now();
    while (Date.now() - start < totalMs) {
      if (cancelRunRef.current || fastForwardRef.current) return;
      if (pausedRef.current) await waitIfPaused();
      await waitMs(Math.min(60, totalMs - (Date.now() - start)));
    }
  }, [waitIfPaused]);

  const drainPlaybackQueue = useCallback(async () => {
    if (runningLoopRef.current) return;
    runningLoopRef.current = true;
    setIsWriting(true);

    try {
      while (!cancelRunRef.current) {
        const entry = queueRef.current.shift();
        if (!entry) {
          if (streamDoneRef.current) break;
          await waitMs(50);
          continue;
        }

        const { step: nextStep, partNumber } = entry;
        await waitIfPaused();
        if (cancelRunRef.current) break;

        setCurrentStep(nextStep);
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

        const speechPromise = nextStep.narration ? speakNarration(nextStep.narration) : Promise.resolve();

        for (const call of nextStep.tool_calls) {
          await waitIfPaused();
          if (cancelRunRef.current) break;

          const bridge = typeof window !== "undefined" ? window.eduBoard : undefined;
          if (bridge) {
            const result = bridge.run(call.tool, call.args);
            setLastToolLog((prev) => [...prev.slice(-14), `${call.tool}: ${result.message}`]);
          }
          if (!fastForwardRef.current) {
            const strokeWait = Math.max(90, Math.round(estimateCallWriteMs(call) / speedRef.current) + 65);
            await waitResponsiveMs(strokeWait);
          }
        }

        setStepsExecutedCount((c) => c + 1);

        if (!fastForwardRef.current) {
          await speechPromise;
        } else {
          stopSpeech();
        }

        const moreComing = queueRef.current.length > 0 || !streamDoneRef.current;
        if (moreComing && !fastForwardRef.current && !cancelRunRef.current) {
          if (autoWriteRef.current) {
            await waitResponsiveMs(Math.max(180, Math.round(STEP_SETTLE_MS / speedRef.current)));
          } else {
            await waitForNextClick();
          }
        }
      }
    } finally {
      runningLoopRef.current = false;
      setIsWriting(false);
      setWaitingForNext(false);
      playbackDoneResolveRef.current?.();
      playbackDoneResolveRef.current = null;
    }
  }, [speakNarration, stopSpeech, waitForNextClick, waitIfPaused, waitResponsiveMs]);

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
    stopSpeech();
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
    const clamped = next >= 2 ? 2 : next >= 1.5 ? 1.5 : 1;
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

  const buildLecturePartPrompt = useCallback((topic: string, partNumber: number, subtopic: string): string => {
    if (partNumber === 1 && !subtopic) {
      return `Begin a comprehensive, in-depth live handwritten OneNote lecture on "${topic}". Start with Part 1: core intuition, governing formulas, clear notes, and a first concrete worked example.`;
    }
    if (subtopic) {
      return `Continue the live lecture on "${topic}" — Part ${partNumber}: ${subtopic}. Write right below on this same OneNote sheet with complete derivations, clear handwritten notes, and a worked example.`;
    }
    return `Continue the live lecture on "${topic}" — Part ${partNumber}: advance naturally to the next deeper mathematical derivation, worked edge-case example, or practical synthesis right below on this same OneNote sheet.`;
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

        const playbackPromise = drainPlaybackQueue();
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
              queueRef.current.push({ step: st, partNumber: partNum });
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
                  queueRef.current.push({ step, partNumber: partNum });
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
          await waitForNextClick();
        }
      }

      if (mySessionId === sessionIdRef.current && lectureActiveRef.current && !cancelRunRef.current) {
        lectureActiveRef.current = false;
        setLectureActiveState(false);
        setStatusMessage(`Completed full lecture on "${lectureOptsRef.current?.topic ?? ""}".`);
      }
    },
    [buildLecturePartPrompt, drainPlaybackQueue, startPartPrefetch, waitForNextClick]
  );

  const startContinuousLecture = useCallback(
    async (opts: ContinuousLectureOptions) => {
      const topic = opts.topic.trim();
      if (topic.length < 2) return;
      stop();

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
      const playbackPromise = drainPlaybackQueue();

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
              queueRef.current.push({ step });
              setStepsReceived((prev) => [...prev, step]);
              setStatusMessage(`Step ${stepCount}: ${step.title}`);
            },
            onDone: (meta) => {
              if (mySessionId !== sessionIdRef.current) return;
              streamDoneRef.current = true;
              setIsStreaming(false);
              latestCursorYRef.current = Math.max(snap.bottomY, meta.cursorY);
              if (!cancelRunRef.current) {
                setStatusMessage(meta.summary);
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
    [drainPlaybackQueue, stop]
  );

  const interruptOrAsk = useCallback(
    async (rawQuestion: string, opts: BoardAgentOptions) => {
      const question = rawQuestion.trim();
      if (!question) return;

      // If a 1-hr lecture is active, pause it, answer the student's doubt right below on the same board, then resume!
      if (lectureActiveRef.current && lectureOptsRef.current) {
        const savedOpts = lectureOptsRef.current;
        const resumePart = Math.min(MAX_LECTURE_PARTS, Math.max(1, currentPartRef.current + 1));
        const resumeSubtopic = latestNextSubtopicRef.current;

        await askAgent(
          `Student interrupted the lecture on "${savedOpts.topic}" with a question: "${question}". Clarify this clearly by hand right below on the board before we resume.`,
          opts,
          question
        );

        if (resumePart <= MAX_LECTURE_PARTS) {
          const mySessionId = ++sessionIdRef.current;
          cancelRunRef.current = false;
          lectureActiveRef.current = true;
          lectureOptsRef.current = savedOpts;
          setLectureActiveState(true);
          const snap = readBoardSnapshot();
          await runLectureLoop(resumePart, resumeSubtopic, snap.bottomY, mySessionId);
        }
        return;
      }

      await askAgent(question, opts);
    },
    [askAgent, runLectureLoop]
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
    togglePause,
    nextStep,
    showAllNow,
    stop,
  };
}
