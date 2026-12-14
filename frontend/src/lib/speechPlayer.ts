/**
 * Shared synchronized TTS playback helper for both the OneNote AI Board and Live Teacher Chalkboard.
 * Tries backend neural voice first (`synthesizeSpeechApi`), falls back smoothly to browser
 * `speechSynthesis`, pulses mouth energy for the 3D avatar, and enforces a safety timer so
 * headless or audio-restricted environments never stall auto-advance.
 */

import { synthesizeSpeechApi } from "@/lib/api";

export interface WordCue {
  word: string;
  offset_ms: number;
  duration_ms?: number;
}

export interface SpeechStartMeta {
  wordCues: WordCue[];
  durationMs: number;
  mode: "audio" | "speech_synthesis" | "silent";
}

export interface SpeakTutorOptions {
  speed?: number;
  voice?: string;
  muted?: boolean;
  onStart?: (meta: SpeechStartMeta) => void;
  onEnergy?: (energy: number) => void;
  onSpeakingChange?: (speaking: boolean) => void;
}

export interface SpeechHandle {
  promise: Promise<void>;
  started: Promise<SpeechStartMeta>;
  getElapsedMs: () => number;
  getDurationMs: () => number;
  cancel: () => void;
}

type TtsPayload = {
  mode: string;
  audio_data_url: string | null;
  word_cues: WordCue[];
};

const MAX_TTS_CACHE = 40;
const MAX_TTS_CHARS = 1650;
const MAX_PRELOAD_IN_FLIGHT = 2;
const ttsPromiseCache = new Map<string, Promise<TtsPayload>>();
const ttsDurationCache = new Map<string, number>();
const preloadWaiters: Array<() => void> = [];
let preloadInFlight = 0;

const SILENT_WAV_DATA_URL =
  "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=";
let sharedAudioEl: HTMLAudioElement | null = null;
let audioUnlocked = false;

function getSharedAudio(): HTMLAudioElement | null {
  if (typeof window === "undefined") return null;
  if (!sharedAudioEl) {
    sharedAudioEl = new Audio();
    sharedAudioEl.preload = "auto";
  }
  return sharedAudioEl;
}

/** Unlock reusable HTMLAudio playback inside a user gesture so slow LLM+TTS responses >5s still speak aloud. */
export function unlockTutorAudio(): void {
  const audio = getSharedAudio();
  if (!audio || audioUnlocked) return;
  try {
    audio.muted = false;
    audio.src = SILENT_WAV_DATA_URL;
    const p = audio.play();
    if (p && typeof p.then === "function") {
      p.then(() => {
        audioUnlocked = true;
      }).catch(() => undefined);
    }
  } catch {
    // Ignore unlock failures on restricted browsers
  }
}

export function resetSpeechPreloadQueue(): void {
  preloadWaiters.length = 0;
}

function drainPreloadWaiters(): void {
  while (preloadInFlight < MAX_PRELOAD_IN_FLIGHT && preloadWaiters.length > 0) {
    const nextJob = preloadWaiters.shift();
    if (nextJob) nextJob();
  }
}

function probeAudioDurationMs(key: string, dataUrl: string): void {
  if (typeof window === "undefined" || ttsDurationCache.has(key)) return;
  const probe = new Audio(dataUrl);
  probe.preload = "metadata";
  probe.onloadedmetadata = () => {
    if (Number.isFinite(probe.duration) && probe.duration > 0) {
      ttsDurationCache.set(key, Math.round(probe.duration * 1000));
      if (ttsDurationCache.size > MAX_TTS_CACHE) {
        const oldest = ttsDurationCache.keys().next().value;
        if (oldest) ttsDurationCache.delete(oldest);
      }
    }
    probe.onloadedmetadata = null;
    probe.onerror = null;
    probe.removeAttribute("src");
  };
  probe.onerror = () => {
    probe.onloadedmetadata = null;
    probe.onerror = null;
  };
  probe.load();
}

function fetchSpeechCached(clipped: string, voice: string): Promise<TtsPayload> {
  const key = `${voice}|${clipped}`;
  const hit = ttsPromiseCache.get(key);
  if (hit) return hit;
  const req = synthesizeSpeechApi(clipped, "-12%", voice)
    .then((res) => {
      if (!res.audio_data_url) {
        // Never cache a transient null audio fallback so retry / next playback can synthesize neural voice
        ttsPromiseCache.delete(key);
      } else {
        probeAudioDurationMs(key, res.audio_data_url);
      }
      return res;
    })
    .catch((err) => {
      ttsPromiseCache.delete(key);
      throw err;
    });
  ttsPromiseCache.set(key, req);
  if (ttsPromiseCache.size > MAX_TTS_CACHE) {
    const oldest = ttsPromiseCache.keys().next().value;
    if (oldest) ttsPromiseCache.delete(oldest);
  }
  return req;
}

export function sanitizeForSpeech(raw: string): string {
  let s = raw.trim();
  if (!s) return "";
  s = s
    .replace(/\$\$?/g, " ")
    .replace(/\\\[|\\\]|\\\(|\\\)/g, " ")
    .replace(/\\+text\{([^}]*)\}/g, "$1")
    .replace(/\\+frac\{([^}]*)\}\{([^}]*)\}/g, "$1 over $2")
    .replace(/\\+sqrt\{([^}]*)\}/g, "square root of $1")
    .replace(/\\+vec\{([^}]*)\}/g, "vector $1")
    .replace(/\\+hat\{([^}]*)\}/g, "$1 hat")
    .replace(/\\+bar\{([^}]*)\}/g, "$1 bar")
    .replace(/\\+(times|cdot)\b/g, " times ")
    .replace(/\\+div\b/g, " divided by ")
    .replace(/\\+pm\b/g, " plus or minus ")
    .replace(/\\+leq?\b/g, " less than or equal to ")
    .replace(/\\+geq?\b/g, " greater than or equal to ")
    .replace(/\\+neq?\b/g, " not equal to ")
    .replace(/\\+approx\b/g, " approximately ")
    .replace(/\\+(to|rightarrow|Rightarrow)\b/g, " to ")
    .replace(/\\+infty\b/g, " infinity ")
    .replace(/\\+([a-zA-Z]+)/g, " $1 ")
    .replace(/\^2\b/g, " squared")
    .replace(/\^3\b/g, " cubed")
    .replace(/\^\{([^}]*)\}/g, " to the power $1")
    .replace(/_\{([^}]*)\}/g, " $1")
    .replace(/[{}]/g, " ")
    .replace(/\\/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return s;
}

/** Pre-synthesize TTS audio + WordBoundary cues through a bounded 2-slot FIFO queue (exact cache key match!). */
export function preloadTutorSpeech(text: string, _speed = 1, voice = "en-US-AndrewNeural"): void {
  const clean = sanitizeForSpeech(text);
  if (!clean) return;
  const clipped = clean.slice(0, MAX_TTS_CHARS);
  const key = `${voice}|${clipped}`;
  if (ttsPromiseCache.has(key)) return;
  const runJob = () => {
    preloadInFlight += 1;
    fetchSpeechCached(clipped, voice)
      .catch(() => undefined)
      .finally(() => {
        preloadInFlight = Math.max(0, preloadInFlight - 1);
        drainPreloadWaiters();
      });
  };
  if (preloadInFlight < MAX_PRELOAD_IN_FLIGHT) {
    runJob();
  } else {
    preloadWaiters.push(runJob);
  }
}

export function speedToRatePct(speed: number): string {
  const delta = Math.round((Math.max(0.6, Math.min(2.2, speed)) - 1) * 100);
  return `${delta >= 0 ? "+" : ""}${delta}%`;
}

let activeAudioGen = 0;

function clearAudioHandlers(audio: HTMLAudioElement): void {
  audio.onloadedmetadata = null;
  audio.onplaying = null;
  audio.onended = null;
  audio.onerror = null;
}

export function stopBrowserAudio(audio: HTMLAudioElement | null): void {
  if (audio) {
    clearAudioHandlers(audio);
    audio.pause();
    audio.removeAttribute("src");
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

export function startTutorSpeech(text: string, opts: SpeakTutorOptions = {}): SpeechHandle {
  const clean = sanitizeForSpeech(text);
  const speed = Math.max(0.6, Math.min(2.2, opts.speed ?? 1));
  if (!clean || opts.muted) {
    const meta: SpeechStartMeta = { wordCues: [], durationMs: 0, mode: "silent" };
    opts.onStart?.(meta);
    return {
      promise: Promise.resolve(),
      started: Promise.resolve(meta),
      getElapsedMs: () => 0,
      getDurationMs: () => 0,
      cancel: () => undefined,
    };
  }

  let cancelled = false;
  let activeAudio: HTMLAudioElement | null = null;
  const myAudioGen = ++activeAudioGen;
  let pulseTimer: number | null = null;
  let safetyTimer: number | null = null;
  let resolver: (() => void) | null = null;
  let startClockMs = 0;
  let activeDurationMs = 0;
  let audioStarted = false;
  let lastAudioMs = 0;
  let lastAudioAdvanceWallMs = 0;
  let maxElapsedMs = 0;
  let startResolved = false;
  let resolveStarted!: (meta: SpeechStartMeta) => void;
  const started = new Promise<SpeechStartMeta>((res) => {
    resolveStarted = res;
  });

  const startPulse = () => {
    if (cancelled || pulseTimer !== null) return;
    opts.onSpeakingChange?.(true);
    pulseTimer = window.setInterval(() => {
      if (cancelled || (activeAudio && (activeAudio.paused || activeAudio.ended))) {
        opts.onEnergy?.(0.04);
        return;
      }
      opts.onEnergy?.(0.28 + Math.random() * 0.52);
    }, 85);
  };

  const emitStart = (meta: SpeechStartMeta) => {
    if (startResolved) return;
    startResolved = true;
    startClockMs = performance.now();
    opts.onStart?.(meta);
    resolveStarted(meta);
  };

  const cleanup = () => {
    if (pulseTimer !== null) {
      window.clearInterval(pulseTimer);
      pulseTimer = null;
    }
    if (safetyTimer !== null) {
      window.clearTimeout(safetyTimer);
      safetyTimer = null;
    }
    if (activeAudio && activeAudioGen === myAudioGen) {
      stopBrowserAudio(activeAudio);
    } else if (!activeAudio && activeAudioGen === myAudioGen) {
      stopBrowserAudio(null);
    }
    activeAudio = null;
    opts.onEnergy?.(0.05);
    opts.onSpeakingChange?.(false);
    emitStart({ wordCues: [], durationMs: 0, mode: "silent" });
    resolver?.();
    resolver = null;
  };

  const promise = (async () => {
    const clipped = clean.slice(0, MAX_TTS_CHARS);
    const estDurationMs = Math.max(1500, Math.round((clipped.split(/\s+/).length * 440) / speed));
    const safetyMs = Math.max(5000, Math.min(55000, Math.round((clipped.length * 115) / speed)));

    let audioPlayedOk = false;
    try {
      const voice = opts.voice || "en-US-AndrewNeural";
      const res = await fetchSpeechCached(clipped, voice);
      if (cancelled || activeAudioGen !== myAudioGen) {
        cleanup();
        return;
      }
      if (res.audio_data_url) {
        const audio = getSharedAudio() ?? new Audio();
        clearAudioHandlers(audio);
        audio.preload = "auto";
        audio.defaultPlaybackRate = speed;
        audio.playbackRate = speed;
        audio.src = res.audio_data_url;
        audio.playbackRate = speed;
        activeAudio = audio;
        const wordCues = Array.isArray(res.word_cues) ? res.word_cues : [];
        const lastCue = wordCues.length ? wordCues[wordCues.length - 1] : null;
        const lastCueMs = lastCue ? lastCue.offset_ms + Math.max(260, lastCue.duration_ms ?? 380) : estDurationMs;
        const probedBaseMs = ttsDurationCache.get(`${voice}|${clipped}`);
        let knownDurMs = Math.round((probedBaseMs ?? lastCueMs) / speed);
        activeDurationMs = knownDurMs;
        audio.onloadedmetadata = () => {
          if (Number.isFinite(audio.duration) && audio.duration > 0) {
            const rawMs = Math.round(audio.duration * 1000);
            ttsDurationCache.set(`${voice}|${clipped}`, rawMs);
            knownDurMs = Math.round(rawMs / speed);
            activeDurationMs = knownDurMs;
          }
        };
        audioPlayedOk = await new Promise<boolean>((resolve) => {
          let settled = false;
          const finish = (ok = true) => {
            if (settled) return;
            settled = true;
            resolver = null;
            resolve(ok);
          };
          resolver = () => finish(true);
          safetyTimer = window.setTimeout(() => finish(true), Math.max(safetyMs, Math.round(lastCueMs / speed) + 2500));
          audio.onended = () => finish(true);
          audio.onerror = () => finish(false);
          const onBegin = () => {
            if (cancelled || settled || activeAudioGen !== myAudioGen) return;
            audio.playbackRate = speed;
            audioStarted = true;
            lastAudioAdvanceWallMs = performance.now();
            startPulse();
            const durMs =
              Number.isFinite(audio.duration) && audio.duration > 0
                ? Math.round((audio.duration * 1000) / speed)
                : knownDurMs;
            activeDurationMs = durMs;
            emitStart({ wordCues, durationMs: durMs, mode: "audio" });
          };
          audio.onplaying = onBegin;
          audio
            .play()
            .then(() => {
              audioUnlocked = true;
              onBegin();
            })
            .catch(() => {
              // Autoplay or audio sink blocked: fall through to browser SpeechSynthesis so voice is NEVER skipped!
              finish(false);
            });
        });
        if (audioPlayedOk) {
          cleanup();
          return;
        }
        if (safetyTimer !== null) {
          window.clearTimeout(safetyTimer);
          safetyTimer = null;
        }
      }
    } catch {
      // Fallback seamlessly to browser SpeechSynthesis below
    }

    if (!cancelled && activeAudioGen === myAudioGen && typeof window !== "undefined" && "speechSynthesis" in window) {
      await new Promise<void>((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          resolver = null;
          resolve();
        };
        resolver = finish;
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(clipped);
        utter.rate = Math.min(2.2, Math.max(0.8, speed * 1.0));
        safetyTimer = window.setTimeout(finish, safetyMs);
        utter.onstart = () => {
          if (!cancelled && !settled) {
            startPulse();
            emitStart({ wordCues: [], durationMs: estDurationMs, mode: "speech_synthesis" });
          }
        };
        utter.onend = finish;
        utter.onerror = finish;
        if (!cancelled) {
          window.speechSynthesis.speak(utter);
          window.speechSynthesis.resume();
        } else {
          finish();
        }
      });
    }
    cleanup();
  })();

  return {
    promise,
    started,
    getElapsedMs: () => {
      const now = performance.now();
      const wallElapsed = startClockMs > 0 ? Math.round(now - startClockMs) : 0;
      if (activeAudio && audioStarted && !activeAudio.paused && !activeAudio.ended) {
        // activeAudio.currentTime is media-timeline seconds; divide by speed for real wall-adjusted elapsed ms
        const curAudioMs = Math.round((activeAudio.currentTime * 1000) / speed);
        if (curAudioMs > lastAudioMs) {
          lastAudioMs = curAudioMs;
          lastAudioAdvanceWallMs = now;
          maxElapsedMs = Math.max(maxElapsedMs, curAudioMs);
          return maxElapsedMs;
        }
        // Only fall back to wall clock if HTMLAudio genuinely stalls (>350ms), never before audio begins
        if (lastAudioAdvanceWallMs > 0 && now - lastAudioAdvanceWallMs > 350) {
          maxElapsedMs = Math.max(maxElapsedMs, wallElapsed);
          return maxElapsedMs;
        }
        return maxElapsedMs;
      }
      if (!startResolved) return 0;
      maxElapsedMs = Math.max(maxElapsedMs, wallElapsed);
      return maxElapsedMs;
    },
    getDurationMs: () => activeDurationMs,
    cancel: () => {
      if (cancelled) return;
      cancelled = true;
      cleanup();
    },
  };
}
