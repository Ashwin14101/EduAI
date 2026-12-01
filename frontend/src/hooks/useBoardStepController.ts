/**
 * useBoardStepController: Manage board step progression & narration-sync animations.
 *
 * Receives board_step WebSocket events, queues them, and provides controls for:
 * - Auto-advance based on narration length
 * - Manual step progression
 * - Interrupt handling (doubt resolution / hotspot)
 */

import { useCallback, useEffect, useRef, useState } from "react";

export interface BoardOp {
  op: "write" | "line" | "arrow" | "rect" | "path" | "ellipse" | "erase";
  id: string;
  x?: number;
  y?: number;
  x2?: number;
  y2?: number;
  text?: string;
  latex?: string;
  size?: number;
  color?: string;
  width?: number;
  points?: [number, number][];
  underline?: boolean;
  dash?: boolean;
}

export interface BoardStep {
  step_number: number;
  narration: string;
  ops: BoardOp[];
}

export interface BoardStepEvent {
  beat_number: number;
  act_number: number;
  step: BoardStep;
  turn_epoch: number;
}

interface UseBoardStepControllerOptions {
  onStepReady?: (step: BoardStep) => void;
  onStepSequenceComplete?: () => void;
  onNarrationStart?: (narration: string) => void;
  onNarrationEnd?: () => void;
}

export function useBoardStepController(options: UseBoardStepControllerOptions = {}) {
  const [steps, setSteps] = useState<BoardStep[]>([]);
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [narrationActive, setNarrationActive] = useState(false);
  const stepsQueueRef = useRef<BoardStep[]>([]);
  const currentEpochRef = useRef(0);
  const narrationTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const synthRef = useRef<SpeechSynthesis | null>(null);

  /**
   * Advance to next step in queue.
   * Called manually by user or automatically after narration finishes.
   */
  const nextStep = useCallback(() => {
    setCurrentStepIndex((prev) => {
      const next = prev + 1;
      if (next >= steps.length) {
        setIsPlaying(false);
        options.onStepSequenceComplete?.();
        return prev;
      }
      return next;
    });
  }, [steps.length, options]);

  /**
   * Register a WebSocket board_step event from the backend.
   * Queues the step for sequential playback.
   */
  const addBoardStep = useCallback((event: BoardStepEvent) => {
    stepsQueueRef.current.push(event.step);
    currentEpochRef.current = event.turn_epoch;
    setSteps((prev) => [...prev, event.step]);
    options.onStepReady?.(event.step);
  }, [options]);

  /**
   * Speak narration via Web Speech API & auto-advance when done.
   * Estimates duration from character count if TTS unavailable.
   */
  const speakNarration = useCallback(
    (narration: string) => {
      // Clear any pending narration timeout
      if (narrationTimeoutRef.current) {
        clearTimeout(narrationTimeoutRef.current);
      }

      // Check if Web Speech API is available
      const synth = window.speechSynthesis;
      if (!synth) {
        console.warn("Web Speech API unavailable, using fallback timing");
        // Fallback: estimate ~150 chars/sec speaking rate
        const estimatedMs = Math.max(2000, (narration.length / 150) * 1000);
        setNarrationActive(true);
        narrationTimeoutRef.current = setTimeout(() => {
          setNarrationActive(false);
          nextStep();
        }, estimatedMs);
        return;
      }

      synthRef.current = synth;
      setNarrationActive(true);
      options.onNarrationStart?.(narration);

      // Cancel any ongoing speech
      synth.cancel();

      const utterance = new SpeechSynthesisUtterance(narration);
      utterance.rate = 1.0;
      utterance.pitch = 1.0;
      utterance.volume = 1.0;

      utterance.onend = () => {
        setNarrationActive(false);
        // Add slight delay before auto-advance for better UX
        narrationTimeoutRef.current = setTimeout(() => {
          options.onNarrationEnd?.();
          nextStep();
        }, 500); // 500ms buffer after TTS ends
      };

      utterance.onerror = (event) => {
        console.error("Speech synthesis error:", event.error);
        setNarrationActive(false);
        // Fallback to manual next-click on error
      };

      synth.speak(utterance);
    },
    [nextStep, options]
  );

  /**
   * Stop current narration and prevent auto-advance.
   */
  const stopNarration = useCallback(() => {
    if (synthRef.current) {
      synthRef.current.cancel();
    }
    if (narrationTimeoutRef.current) {
      clearTimeout(narrationTimeoutRef.current);
    }
    setNarrationActive(false);
  }, []);

  const previousStep = useCallback(() => {
    setCurrentStepIndex((prev) => Math.max(0, prev - 1));
  }, []);

  const resetSteps = useCallback(() => {
    setCurrentStepIndex(0);
    setSteps([]);
    stepsQueueRef.current = [];
  }, []);

  const pause = useCallback(() => {
    setIsPlaying(false);
  }, []);

  const resume = useCallback(() => {
    setIsPlaying(true);
  }, []);

  /**
   * Handle interrupt (confusion hotspot / doubt resolution).
   * Pauses current narration, fetches clarification from backend.
   */
  const handleInterrupt = useCallback(
    async (hotspotId: string, sessionId: string) => {
      stopNarration();
      setIsPlaying(false);

      try {
        const response = await fetch(
          `/api/v1/board/${sessionId}/interrupt`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              hotspot_id: hotspotId,
              turn_epoch: currentEpochRef.current,
            }),
          }
        );

        if (!response.ok) {
          console.error("Interrupt request failed:", response.statusText);
          return;
        }

        const data = await response.json();
        // Backend will push new board_step events via WebSocket
        // This hook's addBoardStep will receive them automatically
        console.log("Interrupt acknowledged, awaiting clarification...", data);
      } catch (error) {
        console.error("Interrupt error:", error);
      }
    },
    [stopNarration]
  );

  return {
    steps,
    currentStepIndex,
    setCurrentStepIndex,
    currentStep: steps[currentStepIndex] || null,
    isPlaying,
    narrationActive,
    addBoardStep,
    nextStep,
    previousStep,
    resetSteps,
    pause,
    resume,
    speakNarration,
    stopNarration,
    handleInterrupt,
  };
}
