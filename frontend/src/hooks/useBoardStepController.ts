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

import { useEffect, useRef, useState } from "react";
import { getApiBaseUrl } from "@/lib/api";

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
  onBeatStarted?: (beat: Beat, actNum: number, beatNum: number) => void;
  onBeatCompleted?: (beat: Beat, actNum: number, beatNum: number) => void;
  onError?: (error: string) => void;
  /** Acts already in memory (e.g. from a PDF upload). When given, no fetch is made. */
  initialActs?: Act[];
}

export function useBoardStepController({
  packId,
  sessionId,
  onBeatStarted,
  onBeatCompleted,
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
  const narratorRef = useRef<HTMLAudioElement | null>(null);

  // Load acts from backend, unless they were already supplied (e.g. from an upload).
  useEffect(() => {
    if (initialActs && initialActs.length > 0) {
      setActs(initialActs);
      setCurrentActNum(0);
      setCurrentBeatNum(0);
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
        setActs(data.acts);
        setCurrentActNum(0);
        setCurrentBeatNum(0);
      } catch (error) {
        const msg = error instanceof Error ? error.message : "Unknown error loading acts";
        onError?.(msg);
      } finally {
        setIsLoading(false);
      }
    };

    if (packId) {
      fetchActs();
    }
  }, [packId, onError, initialActs]);

  // Auto-advance beats when not paused
  useEffect(() => {
    if (isLoading || isPaused || acts.length === 0) return;

    const currentAct = acts[currentActNum];
    if (!currentAct || currentBeatNum >= currentAct.beats.length) {
      // Move to next act
      if (currentActNum < acts.length - 1) {
        setCurrentActNum(currentActNum + 1);
        setCurrentBeatNum(0);
      }
      return;
    }

    const beat = currentAct.beats[currentBeatNum];
    if (!beat) return;

    // Notify that beat started
    onBeatStarted?.(beat, currentActNum, currentBeatNum);

    // Play narration (if TTS available)
    if (narratorRef.current && beat.narration) {
      // In production: generate TTS or use pre-rendered audio
      // For now: just log
      console.log("[Narration]", beat.narration);
    }

    // Handle pause logic
    if (beat.pause_after) {
      setUserWaitingForClick(true);
    } else {
      // Auto-advance after delay
      pauseTimeoutRef.current = setTimeout(() => {
        setCurrentBeatNum((prev) => prev + 1);
        onBeatCompleted?.(beat, currentActNum, currentBeatNum);
      }, 1200); // 1.2s default beat spacing
    }

    return () => {
      if (pauseTimeoutRef.current) {
        clearTimeout(pauseTimeoutRef.current);
      }
    };
  }, [
    isLoading,
    isPaused,
    acts,
    currentActNum,
    currentBeatNum,
    onBeatStarted,
    onBeatCompleted,
  ]);

  // User clicks to advance when waiting
  const advanceToNextBeat = () => {
    if (userWaitingForClick) {
      const currentAct = acts[currentActNum];
      const beat = currentAct?.beats[currentBeatNum];
      if (beat) {
        onBeatCompleted?.(beat, currentActNum, currentBeatNum);
      }
      setUserWaitingForClick(false);
      setCurrentBeatNum((prev) => prev + 1);
    }
  };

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
    totalProgress: `${currentActNum + 1}/${acts.length} acts • Beat ${currentBeatNum + 1}`,
  };
}
