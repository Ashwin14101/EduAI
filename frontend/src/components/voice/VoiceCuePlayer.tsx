"use client";

import React, { useEffect, useRef, useState } from "react";
import { Volume2, Square, Gauge } from "lucide-react";
import { synthesizeSpeechApi } from "@/lib/api";

export interface VoiceCuePlayerProps {
  text: string;
}

const SPEED_OPTIONS = [
  { label: "0.75x", edgeRate: "-25%", webRate: 0.75 },
  { label: "1.0x", edgeRate: "+0%", webRate: 1.0 },
  { label: "1.25x", edgeRate: "+25%", webRate: 1.25 },
  { label: "1.5x", edgeRate: "+50%", webRate: 1.5 },
];

export function VoiceCuePlayer({ text }: VoiceCuePlayerProps) {
  const [speedIdx, setSpeedIdx] = useState(1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [activeWordIdx, setActiveWordIdx] = useState<number>(-1);
  const [words, setWords] = useState<string[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const timersRef = useRef<number[]>([]);

  const stopPlayback = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsPlaying(false);
    setActiveWordIdx(-1);
  };

  useEffect(() => {
    return () => stopPlayback();
  }, [text]);

  const handlePlay = async () => {
    if (isPlaying) {
      stopPlayback();
      return;
    }
    const speed = SPEED_OPTIONS[speedIdx];
    const splitWords = text.split(/\s+/).filter(Boolean);
    setWords(splitWords);
    setIsPlaying(true);
    setActiveWordIdx(0);

    try {
      const res = await synthesizeSpeechApi(text, speed.edgeRate);
      if (res.audio_data_url) {
        const audio = new Audio(res.audio_data_url);
        audioRef.current = audio;
        res.word_cues.forEach((cue, idx) => {
          const tid = window.setTimeout(() => setActiveWordIdx(idx), cue.offset_ms);
          timersRef.current.push(tid);
        });
        audio.onended = () => stopPlayback();
        await audio.play();
        return;
      }
    } catch {
      // Fall through cleanly to browser Web Speech API
    }

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      const utter = new SpeechSynthesisUtterance(text);
      utter.rate = speed.webRate;
      splitWords.forEach((_, idx) => {
        const ms = Math.round((idx * 340) / speed.webRate);
        const tid = window.setTimeout(() => setActiveWordIdx(idx), ms);
        timersRef.current.push(tid);
      });
      utter.onend = () => stopPlayback();
      utter.onerror = () => stopPlayback();
      window.speechSynthesis.speak(utter);
    } else {
      stopPlayback();
    }
  };

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: "10px",
        flexWrap: "wrap",
        padding: "8px 12px",
        borderRadius: "8px",
        background: "rgba(255,255,255,0.03)",
        border: "1px solid var(--border)",
      }}
    >
      <button onClick={handlePlay} className={isPlaying ? "btn btn-primary" : "btn"} style={{ padding: "5px 11px", fontSize: "0.75rem" }}>
        {isPlaying ? <Square size={12} /> : <Volume2 size={13} />}
        {isPlaying ? "Stop Narrator" : "Play Word-Synced Voice"}
      </button>

      <div style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
        <Gauge size={12} color="var(--fg-muted)" />
        {SPEED_OPTIONS.map((opt, idx) => (
          <button
            key={opt.label}
            onClick={() => setSpeedIdx(idx)}
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: "0.68rem",
              padding: "2px 6px",
              borderRadius: "4px",
              border: speedIdx === idx ? "1px solid var(--accent-bright)" : "1px solid var(--border)",
              background: speedIdx === idx ? "var(--accent-soft)" : "transparent",
              color: speedIdx === idx ? "var(--accent-bright)" : "var(--fg-muted)",
              cursor: "pointer",
            }}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {isPlaying && words.length > 0 && (
        <div style={{ fontSize: "0.78rem", color: "var(--fg-muted)", flex: 1, minWidth: "200px" }}>
          {words.map((w, i) => (
            <span
              key={`${w}-${i}`}
              style={{
                color: i === activeWordIdx ? "var(--accent-bright)" : i < activeWordIdx ? "var(--fg)" : "var(--fg-dim)",
                fontWeight: i === activeWordIdx ? 600 : 400,
                transition: "color 120ms ease",
                marginRight: "4px",
              }}
            >
              {w}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
