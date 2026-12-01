"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Volume2, Square, Sparkles, Radio, UserCheck } from "lucide-react";
import { LipsyncEn } from "@/lib/talkinghead/lipsync-en.mjs";
import { synthesizeSpeechApi } from "@/lib/api";
import { TutorCharacter3D as ThreeHumanHost } from "@/components/avatar/TutorCharacter3D";

export interface SoraAgentHostProps {
  name: string;
  role: string;
  portraitUrl?: string;
  speechText: string;
  voice?: string;
  autoSpeak?: boolean;
  onGeneratePortrait?: () => void;
  onSpeechComplete?: () => void;
  isGeneratingPortrait?: boolean;
}

const VISEME_OPENNESS: Record<string, number> = {
  aa: 0.92,
  O: 0.78,
  E: 0.65,
  I: 0.48,
  U: 0.42,
  CH: 0.35,
  TH: 0.28,
  RR: 0.3,
  DD: 0.25,
  kk: 0.24,
  nn: 0.22,
  SS: 0.18,
  FF: 0.14,
  PP: 0.04,
};

/**
 * Sora-Style AI Agent Host powered by:
 * 1) Live Gemini Image studio portrait
 * 2) MIT TalkingHead LipsyncEn phoneme/viseme engine
 * 3) Edge-TTS WordBoundary audio playback + 60fps audio-reactive studio framing
 */
export function SoraAgentHost({
  name,
  role,
  portraitUrl,
  speechText,
  voice = "en-US-AndrewNeural",
  autoSpeak = false,
  onGeneratePortrait,
  onSpeechComplete,
  isGeneratingPortrait = false,
}: SoraAgentHostProps) {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [activeWordIdx, setActiveWordIdx] = useState(-1);
  const [mouthEnergy, setMouthEnergy] = useState(0.05);
  const [activeViseme, setActiveViseme] = useState("PP");
  const [view3DAvatar, setView3DAvatar] = useState(true);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const timersRef = useRef<number[]>([]);
  const lastSpokenRef = useRef<string>("");
  const mouthEnergyRef = useRef<number>(0.05);

  const lipsync = useMemo(() => new LipsyncEn(), []);
  const words = useMemo(() => speechText.split(/\s+/).filter(Boolean), [speechText]);

  const stopAudio = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
    setActiveWordIdx(-1);
    setMouthEnergy(0.05);
    mouthEnergyRef.current = 0.05;
    setActiveViseme("PP");
  };

  useEffect(() => {
    return () => stopAudio();
  }, []);

  const speakNow = async () => {
    if (!speechText.trim()) return;
    stopAudio();
    setIsSpeaking(true);
    setActiveWordIdx(0);

    const scheduleWordVisemes = (word: string, startDelayMs: number) => {
      const processed = lipsync.preProcessText(word);
      const vis = lipsync.wordsToVisemes(processed);
      if (!vis.visemes.length) return;
      vis.visemes.forEach((v: string, i: number) => {
        const tMs = startDelayMs + Math.round((vis.times[i] || i) * 75);
        const id = window.setTimeout(() => {
          setActiveViseme(v);
          const energy = VISEME_OPENNESS[v] ?? 0.35;
          setMouthEnergy(energy);
          mouthEnergyRef.current = energy;
        }, tMs);
        timersRef.current.push(id);
      });
    };

    try {
      const res = await synthesizeSpeechApi(speechText.slice(0, 950), "+0%", voice);
      if (res.audio_data_url) {
        const audio = new Audio(res.audio_data_url);
        audioRef.current = audio;
        res.word_cues.forEach((cue, idx) => {
          const id = window.setTimeout(() => {
            setActiveWordIdx(idx);
            scheduleWordVisemes(cue.word, 0);
          }, cue.offset_ms);
          timersRef.current.push(id);
        });
        audio.onended = () => {
          setIsSpeaking(false);
          setMouthEnergy(0.05);
          setActiveWordIdx(-1);
          onSpeechComplete?.();
        };
        await audio.play();
        return;
      }
    } catch {
      // Graceful Web Speech API fallback with MIT TalkingHead visemes
    }

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      const utter = new SpeechSynthesisUtterance(speechText.slice(0, 950));
      utter.rate = 1.02;
      words.forEach((w, idx) => {
        const startMs = idx * 320;
        const id = window.setTimeout(() => {
          setActiveWordIdx(idx);
          scheduleWordVisemes(w, 0);
        }, startMs);
        timersRef.current.push(id);
      });
      utter.onend = () => {
        setIsSpeaking(false);
        setMouthEnergy(0.05);
        setActiveWordIdx(-1);
        onSpeechComplete?.();
      };
      window.speechSynthesis.speak(utter);
    } else {
      setIsSpeaking(false);
      onSpeechComplete?.();
    }
  };

  useEffect(() => {
    if (autoSpeak && speechText && speechText !== lastSpokenRef.current) {
      lastSpokenRef.current = speechText;
      speakNow();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSpeak, speechText]);

  const currentCaption =
    activeWordIdx >= 0
      ? words.slice(Math.max(0, activeWordIdx - 4), Math.min(words.length, activeWordIdx + 8)).join(" ")
      : words.slice(0, 14).join(" ");

  return (
    <div
      style={{
        borderRadius: "16px",
        border: isSpeaking ? "1px solid rgba(0, 212, 184, 0.5)" : "1px solid var(--border)",
        background: "linear-gradient(160deg, rgba(16,19,28,0.96), rgba(9,11,16,0.98))",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        flexShrink: 0,
        boxShadow: isSpeaking ? "0 0 28px rgba(0, 212, 184, 0.14)" : "none",
      }}
    >
      {/* Visual Avatar Studio Stage: Live Three.js 3D Animated Avatar Head or Studio Portrait */}
      <div
        style={{
          position: "relative",
          height: "175px",
          background: "radial-gradient(circle at 50% 35%, rgba(0,212,184,0.12), rgba(9,11,18,0.98) 72%)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
        }}
      >
        {view3DAvatar ? (
          <div style={{ width: "100%", height: "100%", position: "relative" }}>
            <ThreeHumanHost
              mouthEnergyRef={mouthEnergyRef}
              isSpeaking={isSpeaking}
              isListening={!isSpeaking}
              seed={name || role || "EduAI-Teacher"}
            />
          </div>
        ) : portraitUrl ? (
          <img
            src={portraitUrl}
            alt={name}
            style={{
              position: "relative",
              width: "114px",
              height: "114px",
              borderRadius: "999px",
              objectFit: "cover",
              border: isSpeaking ? "2px solid #00d4b8" : "2px solid rgba(255,183,0,0.38)",
              transform: isSpeaking ? `scale(${1 + mouthEnergy * 0.045}) translateY(${-mouthEnergy * 2}px)` : "scale(1)",
              transition: "transform 95ms ease-out",
            }}
          />
        ) : (
          <div
            style={{
              position: "relative",
              width: "96px",
              height: "96px",
              borderRadius: "999px",
              border: "2px solid rgba(255, 183, 0, 0.4)",
              background: "linear-gradient(135deg, #1b2234, #0f121b)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: "6px",
              transform: isSpeaking ? `scale(${1 + mouthEnergy * 0.04})` : "scale(1)",
            }}
          >
            <span className="font-serif" style={{ fontSize: "2.3rem", color: "#ffb700" }}>
              {name.slice(0, 1).toUpperCase()}
            </span>
          </div>
        )}

        {/* Top badges */}
        <div
          style={{
            position: "absolute",
            top: "10px",
            left: "12px",
            right: "12px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            zIndex: 5,
          }}
        >
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              padding: "3px 10px",
              borderRadius: "999px",
              background: "rgba(9,11,16,0.78)",
              border: "1px solid var(--border)",
              fontSize: "0.72rem",
              color: isSpeaking ? "#00d4b8" : "var(--fg-muted)",
            }}
          >
            <Radio size={11} /> {isSpeaking ? "Speaking" : "Ready"}
          </span>

          <div style={{ display: "flex", gap: "6px" }}>
            <button
              type="button"
              onClick={() => setView3DAvatar((v) => !v)}
              title="Toggle between 3D animated avatar head and studio portrait"
              className="btn"
              style={{
                padding: "4px 9px",
                borderRadius: "999px",
                fontSize: "0.72rem",
                background: view3DAvatar ? "rgba(0, 212, 184, 0.22)" : "rgba(9,11,16,0.82)",
                color: view3DAvatar ? "#00d4b8" : "var(--fg-muted)",
                border: view3DAvatar ? "1px solid #00d4b8" : "1px solid var(--border)",
              }}
            >
              <UserCheck size={11} /> {view3DAvatar ? "3D Human" : "2D Portrait"}
            </button>
            {onGeneratePortrait && (
              <button
                type="button"
                onClick={onGeneratePortrait}
                disabled={isGeneratingPortrait}
                className="btn"
                style={{
                  padding: "4px 10px",
                  borderRadius: "999px",
                  fontSize: "0.72rem",
                  background: "rgba(9,11,16,0.82)",
                }}
              >
                <Sparkles size={11} color="#ffb700" />
                {isGeneratingPortrait ? "Rendering…" : "Refresh"}
              </button>
            )}
          </div>
        </div>

        {/* Bottom viseme equalizer bar */}
        <div
          style={{
            position: "absolute",
            bottom: "10px",
            display: "flex",
            alignItems: "flex-end",
            gap: "3px",
            height: "18px",
          }}
        >
          {[0.35, 0.7, 1.0, 0.85, 0.55, 0.9, 0.45].map((mult, idx) => (
            <span
              key={idx}
              style={{
                width: "4px",
                height: `${Math.max(4, Math.round((isSpeaking ? mouthEnergy : 0.12) * mult * 18))}px`,
                borderRadius: "99px",
                background: idx % 2 === 0 ? "#00d4b8" : "#ffb700",
                transition: "height 80ms ease-out",
              }}
            />
          ))}
        </div>
      </div>

      {/* Host Meta + Live Caption Bar */}
      <div style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: "8px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px" }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: "0.92rem", fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {name}
            </div>
            <div style={{ fontSize: "0.74rem", color: "var(--fg-muted)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {role}
            </div>
          </div>
          <button
            type="button"
            onClick={() => (isSpeaking ? stopAudio() : speakNow())}
            className={isSpeaking ? "btn" : "btn btn-primary"}
            style={{ padding: "6px 12px", fontSize: "0.76rem", borderRadius: "999px", flexShrink: 0 }}
          >
            {isSpeaking ? (
              <>
                <Square size={12} /> Mute Host
              </>
            ) : (
              <>
                <Volume2 size={13} /> Speak Live
              </>
            )}
          </button>
        </div>

        {currentCaption && (
          <div
            style={{
              padding: "8px 10px",
              borderRadius: "8px",
              background: "rgba(255,255,255,0.03)",
              border: "1px solid var(--border)",
              fontSize: "0.78rem",
              color: "#e2e8f0",
              lineHeight: 1.45,
            }}
          >
            “{currentCaption}
            {words.length > 14 ? "…" : ""}”
          </div>
        )}
      </div>
    </div>
  );
}
