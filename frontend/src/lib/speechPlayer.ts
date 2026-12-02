/**
 * Shared synchronized TTS playback helper for both the OneNote AI Board and Live Teacher Chalkboard.
 * Tries backend neural voice first (`synthesizeSpeechApi`), falls back smoothly to browser
 * `speechSynthesis`, pulses mouth energy for the 3D avatar, and enforces a safety timer so
 * headless or audio-restricted environments never stall auto-advance.
 */

import { synthesizeSpeechApi } from "@/lib/api";

export interface SpeakTutorOptions {
  speed?: number;
  voice?: string;
  muted?: boolean;
  onEnergy?: (energy: number) => void;
  onSpeakingChange?: (speaking: boolean) => void;
}

export interface SpeechHandle {
  promise: Promise<void>;
  cancel: () => void;
}

export function speedToRatePct(speed: number): string {
  const delta = Math.round((Math.max(0.6, Math.min(2.2, speed)) - 1) * 100);
  return `${delta >= 0 ? "+" : ""}${delta}%`;
}

export function stopBrowserAudio(audio: HTMLAudioElement | null): void {
  if (audio) {
    audio.pause();
    audio.src = "";
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

export function startTutorSpeech(text: string, opts: SpeakTutorOptions = {}): SpeechHandle {
  const clean = text.trim();
  const speed = Math.max(0.6, Math.min(2.2, opts.speed ?? 1));
  if (!clean || opts.muted) {
    return { promise: Promise.resolve(), cancel: () => undefined };
  }

  let cancelled = false;
  let activeAudio: HTMLAudioElement | null = null;
  let pulseTimer: number | null = null;
  let safetyTimer: number | null = null;
  let resolver: (() => void) | null = null;

  const cleanup = () => {
    if (pulseTimer !== null) {
      window.clearInterval(pulseTimer);
      pulseTimer = null;
    }
    if (safetyTimer !== null) {
      window.clearTimeout(safetyTimer);
      safetyTimer = null;
    }
    stopBrowserAudio(activeAudio);
    activeAudio = null;
    opts.onEnergy?.(0.05);
    opts.onSpeakingChange?.(false);
    resolver?.();
    resolver = null;
  };

  const promise = (async () => {
    opts.onSpeakingChange?.(true);
    pulseTimer = window.setInterval(() => {
      opts.onEnergy?.(0.25 + Math.random() * 0.55);
    }, 95);

    const clipped = clean.slice(0, 700);
    const safetyMs = Math.max(2200, Math.min(12000, Math.round((clipped.length * 75) / speed)));

    try {
      const res = await synthesizeSpeechApi(clipped, speedToRatePct(speed), opts.voice || "en-US-AndrewNeural");
      if (cancelled) {
        cleanup();
        return;
      }
      if (res.audio_data_url) {
        const audio = new Audio(res.audio_data_url);
        audio.playbackRate = speed;
        activeAudio = audio;
        await new Promise<void>((resolve) => {
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            resolver = null;
            resolve();
          };
          resolver = finish;
          safetyTimer = window.setTimeout(finish, safetyMs);
          audio.onended = finish;
          audio.onerror = finish;
          audio.play().catch(finish);
        });
        cleanup();
        return;
      }
    } catch {
      // Fallback seamlessly to browser SpeechSynthesis below
    }

    if (!cancelled && typeof window !== "undefined" && "speechSynthesis" in window) {
      await new Promise<void>((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          resolver = null;
          resolve();
        };
        resolver = finish;
        const utter = new SpeechSynthesisUtterance(clipped);
        utter.rate = Math.min(2.2, Math.max(0.8, speed * 1.02));
        safetyTimer = window.setTimeout(finish, safetyMs);
        utter.onend = finish;
        utter.onerror = finish;
        window.speechSynthesis.speak(utter);
      });
    }
    cleanup();
  })();

  return {
    promise,
    cancel: () => {
      if (cancelled) return;
      cancelled = true;
      cleanup();
    },
  };
}
