/**
 * useBoardStepController: Manage progressive Act → Beat rendering on whiteboard.
 *
 * Flow:
 * 1. Load acts from `/api/v1/knowledge/materials/{packId}/acts`
 * 2. For each act, iterate beats sequentially
 * 3. Send board ops via WebSocket (write, latex, arrow, etc.)
 * 4. Play AI narration audio (TTS or pre-rendered)
 * 5. Wait for user click or pause timeout before next beat
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { getApiBaseUrl } from "@/lib/api";
import { SpeechHandle, startTutorSpeech } from "@/lib/speechPlayer";

export interface BoardOp {
  op: "write" | "latex" | "arrow" | "clear_board" | "highlight";
  id: string;
  x: number;
  y: number;
  text?: string;
  latex?: string;
  size?: number;
  color?: string;
}

export interface Beat {
  beat_number: number;
  title?: string;
  narration: string;
  ops: BoardOp[];
  pause_after: boolean;
  math_validated: boolean;
}

export interface Act {
  act_number: number;
  title: string;
  beats: Beat[];
  page: number;
  source_file: string;
  total_beats: number;
}

export interface ActsResponse {
  pack_id: string;
  title: string;
  acts: Act[];
  total_acts: number;
}

export interface UseBoardStepControllerProps {
  packId: string;
  sessionId: string;
  autoPlay?: boolean;
  playbackSpeed?: number;
  muted?: boolean;
  personaVoice?: string;
  onBeatStarted?: (beat: Beat, actNum: number, beatNum: number) => void;
  onBeatCompleted?: (beat: Beat, actNum: number, beatNum: number) => void;
  onSpokenLine?: (text: string) => void;
  onActFinished?: () => void;
  onError?: (error: string) => void;
  /** Acts already in memory (e.g. from a PDF upload). When given, no fetch is made. */
  initialActs?: Act[];
}

export function useBoardStepController({
  packId,
  sessionId,
  autoPlay = true,
  playbackSpeed = 1,
  muted = false,
  personaVoice,
  onBeatStarted,
  onBeatCompleted,
  onSpokenLine,
  onActFinished,
  onError,
  initialActs,
}: UseBoardStepControllerProps) {
  const [acts, setActs] = useState<Act[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [currentActNum, setCurrentActNum] = useState(0);
  const [currentBeatNum, setCurrentBeatNum] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [userWaitingForClick, setUserWaitingForClick] = useState(false);
  const pauseTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const speechRef = useRef<SpeechHandle | null>(null);
  const finishedKeyRef = useRef<string>("");
  const callbacksRef = useRef({ onBeatStarted, onBeatCompleted, onSpokenLine, onActFinished, onError });
  callbacksRef.current = { onBeatStarted, onBeatCompleted, onSpokenLine, onActFinished, onError };

  const stopPlayback = useCallback(() => {
    if (pauseTimeoutRef.current) {
      clearTimeout(pauseTimeoutRef.current);
      pauseTimeoutRef.current = null;
    }
    speechRef.current?.cancel();
    speechRef.current = null;
  }, []);

  // Load acts from backend, unless they were already supplied (e.g. from an upload).
  useEffect(() => {
    if (initialActs && initialActs.length > 0) {
      stopPlayback();
      finishedKeyRef.current = "";
      setActs(initialActs);
      setCurrentActNum(0);
      setCurrentBeatNum(0);
      setUserWaitingForClick(false);
      setIsLoading(false);
      return;
    }
    if (!packId) {
      setIsLoading(false);
      return;
    }
    const fetchActs = async () => {
      try {
        setIsLoading(true);
        const response = await fetch(
          `${getApiBaseUrl()}/api/v1/knowledge/materials/${packId}/acts`,
          { credentials: "include" }
        );
        if (!response.ok) {
          throw new Error(`Failed to load acts: ${response.statusText}`);
        }
        const data: ActsResponse = await response.json();
        finishedKeyRef.current = "";
        setActs(data.acts);
        setCurrentActNum(0);
        setCurrentBeatNum(0);
      } catch (error) {
        const msg = error instanceof Error ? error.message : "Unknown error loading acts";
        callbacksRef.current.onError?.(msg);
      } finally {
        setIsLoading(false);
      }
    };

    fetchActs();
  }, [packId, initialActs, stopPlayback]);

  // Auto-write, speak aloud, and auto-advance beats + chapters seamlessly
  useEffect(() => {
    if (isLoading || isPaused || acts.length === 0) return;

    const currentAct = acts[currentActNum];
    if (!currentAct || currentBeatNum >= currentAct.beats.length) {
      if (currentActNum < acts.length - 1) {
        setCurrentActNum((prev) => prev + 1);
        setCurrentBeatNum(0);
      } else {
        const doneKey = `${acts.length}:${acts[0]?.title || ""}:${currentActNum}`;
        if (finishedKeyRef.current !== doneKey) {
          finishedKeyRef.current = doneKey;
          callbacksRef.current.onActFinished?.();
        }
      }
      return;
    }

    const beat = currentAct.beats[currentBeatNum];
    if (!beat) return;

    let cancelled = false;
    callbacksRef.current.onBeatStarted?.(beat, currentActNum, currentBeatNum);
    if (beat.narration) callbacksRef.current.onSpokenLine?.(beat.narration);

    const shouldPauseForClick = !autoPlay && beat.pause_after;
    if (shouldPauseForClick) {
      setUserWaitingForClick(true);
      if (!muted && beat.narration) {
        const handle = startTutorSpeech(beat.narration, { speed: playbackSpeed, voice: personaVoice });
        speechRef.current = handle;
      }
      return () => {
        cancelled = true;
        stopPlayback();
      };
    }

    setUserWaitingForClick(false);
    const speed = Math.max(0.6, Math.min(2.2, playbackSpeed));
    const opsChars = beat.ops.reduce((sum, op) => sum + (op.text?.length || 0) + (op.latex?.length || 0), 0);
    const writeWaitMs = Math.max(850, Math.min(4200, Math.round((Math.max(18, opsChars) * 24) / speed)));

    const writePromise = new Promise<void>((resolve) => {
      pauseTimeoutRef.current = setTimeout(resolve, writeWaitMs);
    });
    const speechHandle = !muted && beat.narration
      ? startTutorSpeech(beat.narration, { speed, voice: personaVoice })
      : { promise: Promise.resolve(), cancel: () => undefined };
    speechRef.current = speechHandle;

    Promise.all([writePromise, speechHandle.promise]).then(() => {
      if (cancelled) return;
      callbacksRef.current.onBeatCompleted?.(beat, currentActNum, currentBeatNum);
      setCurrentBeatNum((prev) => prev + 1);
    });

    return () => {
      cancelled = true;
      stopPlayback();
    };
  }, [
    isLoading,
    isPaused,
    autoPlay,
    playbackSpeed,
    muted,
    personaVoice,
    acts,
    currentActNum,
    currentBeatNum,
    stopPlayback,
  ]);

  // Advance immediately when the student clicks Next step (works in both manual and auto-play)
  const advanceToNextBeat = useCallback(() => {
    stopPlayback();
    const currentAct = acts[currentActNum];
    const beat = currentAct?.beats[currentBeatNum];
    if (beat) {
      callbacksRef.current.onBeatCompleted?.(beat, currentActNum, currentBeatNum);
    }
    setUserWaitingForClick(false);
    setCurrentBeatNum((prev) => prev + 1);
  }, [acts, currentActNum, currentBeatNum, stopPlayback]);

  const jumpToBeat = useCallback((actIdx: number, beatIdx = 0) => {
    stopPlayback();
    setUserWaitingForClick(false);
    setCurrentActNum(Math.max(0, actIdx));
    setCurrentBeatNum(Math.max(0, beatIdx));
  }, [stopPlayback]);

  // Get current beat for rendering
  const getCurrentBeat = (): Beat | null => {
    const act = acts[currentActNum];
    if (!act || currentBeatNum >= act.beats.length) return null;
    return act.beats[currentBeatNum];
  };

  return {
    acts,
    isLoading,
    currentActNum,
    currentBeatNum,
    currentBeat: getCurrentBeat(),
    isPaused,
    userWaitingForClick,
    setIsPaused,
    advanceToNextBeat,
    jumpToBeat,
    totalProgress: `${currentActNum + 1}/${acts.length} acts • Beat ${currentBeatNum + 1}`,
  };
}
