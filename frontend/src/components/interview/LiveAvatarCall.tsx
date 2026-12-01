"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import DailyIframe, { DailyCall } from "@daily-co/daily-js";
import * as THREE from "three";
import { Mic, MicOff, RefreshCw, User } from "lucide-react";
import { LipsyncEn } from "@/lib/talkinghead/lipsync-en.mjs";
import {
  getApiBaseUrl,
  sendInterviewTurnApi,
  synthesizeSpeechApi,
  VisualDirective,
} from "@/lib/api";

export interface DeliveryMetrics {
  spokenWords: number;
  wpm: number;
  fillerCount: number;
  fillerBreakdown: Record<string, number>;
  avgResponseLatencyMs: number;
  clarityScore: number;
}

export interface LiveAvatarCallProps {
  sessionId: string;
  mode: "tavus_webrtc" | "local_realtime";
  conversationUrl?: string;
  wsUrl?: string;
  personaTitle: string;
  targetRole: string;
  voice: string;
  openingMessage: string;
  portraitUrl?: string;
  isMicOn: boolean;
  isCamOn: boolean;
  isAiMuted: boolean;
  showCaptions: boolean;
  codeValue: string;
  codeStdout: string;
  queuedCandidateContext?: string;
  isRefreshingPortrait?: boolean;
  onRefreshPortrait?: () => void;
  onConsumeQueuedContext?: () => void;
  onTranscriptUpdate: (entry: { role: "interviewer" | "candidate"; text: string; signalNote?: string }) => void;
  onPhaseChange: (phase: number, phaseLabel: string) => void;
  onVisualDirective: (directive: VisualDirective) => void;
  onMetricsUpdate: (metrics: DeliveryMetrics) => void;
  onAiSpeakingChange?: (speaking: boolean) => void;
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

const FILLER_TERMS = ["um", "uh", "like", "you know", "actually", "basically", "literally", "sort of", "kind of"];

const SKIN_PALETTE = [0xf2cbb0, 0xe3b38f, 0xc9906b, 0xa66c4b, 0x7a4a31];
const HAIR_PALETTE = [0x171923, 0x2d211b, 0x4a3323, 0x1e293b, 0x3b2f2f];
const SUIT_PALETTE = [0x161b28, 0x1f2937, 0x1e1b2e, 0x162a2a, 0x261c2c];

function deriveThreePalette(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const idx = Math.abs(h);
  return {
    skin: SKIN_PALETTE[idx % SKIN_PALETTE.length],
    hair: HAIR_PALETTE[(idx >> 3) % HAIR_PALETTE.length],
    suit: SUIT_PALETTE[(idx >> 6) % SUIT_PALETTE.length],
  };
}

/**
 * 3D Human Studio Bust rendered via Three.js with dynamic persona traits, natural blinks,
 * eye-contact saccades, listening nods, and lip/jaw blendshape animation driven by LipsyncEn visemes.
 */
export function ThreeHumanHost({
  mouthEnergyRef,
  isSpeaking,
  isListening,
  seed,
}: {
  mouthEnergyRef: React.MutableRefObject<number>;
  isSpeaking: boolean;
  isListening: boolean;
  seed: string;
}) {
  const palette = useMemo(() => deriveThreePalette(seed), [seed]);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const speakingRef = useRef(isSpeaking);
  const listeningRef = useRef(isListening);
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    speakingRef.current = isSpeaking;
    listeningRef.current = isListening;
  }, [isSpeaking, isListening]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x090b12);

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 480;
    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 50);
    camera.position.set(0, 0.18, 2.35);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, failIfMajorPerformanceCaveat: false });
    } catch {
      setWebglFailed(true);
      return;
    }
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    // Studio 3-point lighting
    const keyLight = new THREE.DirectionalLight(0xfff1e0, 2.2);
    keyLight.position.set(2.2, 2.5, 3.2);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x64d2ff, 0.85);
    fillLight.position.set(-2.5, 1.0, 2.0);
    scene.add(fillLight);

    const rimLight = new THREE.PointLight(0x00d4b8, 1.6, 8);
    rimLight.position.set(-1.6, 1.6, -1.8);
    scene.add(rimLight);

    scene.add(new THREE.AmbientLight(0xdbe4ff, 0.45));

    const skinMat = new THREE.MeshStandardMaterial({
      color: palette.skin,
      roughness: 0.52,
      metalness: 0.04,
    });
    const hairMat = new THREE.MeshStandardMaterial({ color: palette.hair, roughness: 0.72 });
    const suitMat = new THREE.MeshStandardMaterial({ color: palette.suit, roughness: 0.65 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.6 });
    const lipMat = new THREE.MeshStandardMaterial({ color: 0xa65f5b, roughness: 0.42 });
    const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.2 });
    const irisMat = new THREE.MeshStandardMaterial({ color: 0x263547, roughness: 0.15 });

    const avatarGroup = new THREE.Group();
    scene.add(avatarGroup);

    // Shoulders & blazer torso
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.68, 0.95, 32), suitMat);
    torso.position.set(0, -0.78, -0.05);
    torso.scale.set(1.35, 1, 0.65);
    avatarGroup.add(torso);

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 0.25, 24), shirtMat);
    collar.position.set(0, -0.35, 0.04);
    avatarGroup.add(collar);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 0.34, 24), skinMat);
    neck.position.set(0, -0.18, -0.01);
    avatarGroup.add(neck);

    // Head pivot for natural breathing / nodding / eye-contact sway
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.22, 0);
    avatarGroup.add(headGroup);

    const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.37, 36, 36), skinMat);
    cranium.scale.set(0.88, 1.08, 0.94);
    headGroup.add(cranium);

    const hairCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.388, 32, 24, 0, Math.PI * 2, 0, Math.PI * 0.46),
      hairMat
    );
    hairCap.scale.set(0.9, 1.04, 0.96);
    hairCap.position.set(0, 0.05, -0.03);
    hairCap.rotation.x = -0.22;
    headGroup.add(hairCap);

    // Nose
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.14, 16), skinMat);
    nose.position.set(0, -0.06, 0.36);
    nose.rotation.x = 0.35;
    headGroup.add(nose);

    // Eyes + eyelids for blinking
    const leftEyeGroup = new THREE.Group();
    leftEyeGroup.position.set(-0.12, 0.08, 0.31);
    const rightEyeGroup = new THREE.Group();
    rightEyeGroup.position.set(0.12, 0.08, 0.31);

    const makeEye = (group: THREE.Group) => {
      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.046, 20, 20), eyeWhiteMat);
      sclera.scale.set(1.1, 0.85, 0.65);
      const iris = new THREE.Mesh(new THREE.SphereGeometry(0.023, 16, 16), irisMat);
      iris.position.set(0, 0, 0.023);
      const lid = new THREE.Mesh(new THREE.SphereGeometry(0.049, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), skinMat);
      lid.scale.set(1.12, 0.9, 0.72);
      lid.rotation.x = -0.35;
      group.add(sclera, iris, lid);
      return { iris, lid };
    };
    const leftEye = makeEye(leftEyeGroup);
    const rightEye = makeEye(rightEyeGroup);
    headGroup.add(leftEyeGroup, rightEyeGroup);

    // Eyebrows
    const browGeo = new THREE.BoxGeometry(0.1, 0.018, 0.03);
    const leftBrow = new THREE.Mesh(browGeo, hairMat);
    leftBrow.position.set(-0.12, 0.16, 0.33);
    leftBrow.rotation.z = 0.08;
    const rightBrow = new THREE.Mesh(browGeo, hairMat);
    rightBrow.position.set(0.12, 0.16, 0.33);
    rightBrow.rotation.z = -0.08;
    headGroup.add(leftBrow, rightBrow);

    // Professor Glasses (Gold/Metallic frames)
    const glassFrameMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.9, roughness: 0.15 });
    const leftLensFrame = new THREE.Mesh(new THREE.RingGeometry(0.044, 0.05, 24), glassFrameMat);
    leftLensFrame.position.set(-0.12, 0.08, 0.35);
    const rightLensFrame = new THREE.Mesh(new THREE.RingGeometry(0.044, 0.05, 24), glassFrameMat);
    rightLensFrame.position.set(0.12, 0.08, 0.35);
    const glassBridge = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.01, 0.01), glassFrameMat);
    glassBridge.position.set(0, 0.115, 0.35);
    headGroup.add(leftLensFrame, rightLensFrame, glassBridge);

    // Upper lip + movable jaw/lower lip
    // Lips are flattened ellipsoids, not rings: rings overlapped into a closed "O" shape.
    const upperLip = new THREE.Mesh(new THREE.SphereGeometry(0.05, 20, 12), lipMat);
    upperLip.scale.set(1.7, 0.3, 0.55);
    upperLip.position.set(0, -0.2, 0.33);
    headGroup.add(upperLip);

    const jawGroup = new THREE.Group();
    jawGroup.position.set(0, -0.2, 0.33);
    const lowerLip = new THREE.Mesh(new THREE.SphereGeometry(0.05, 20, 12), lipMat);
    lowerLip.scale.set(1.6, 0.28, 0.55);
    lowerLip.position.set(0, -0.035, 0);
    jawGroup.add(lowerLip);
    headGroup.add(jawGroup);

    let rafId = 0;
    let t = 0;
    let nextBlink = 2.8;
    let smoothedMouth = 0;

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 480;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", handleResize);

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      t += 0.016;

      // Natural breathing & attentive head motion
      avatarGroup.position.y = Math.sin(t * 1.4) * 0.012;

      // Gentle full-body rotation when speaking (like friendly professor gesturing)
      avatarGroup.rotation.y = Math.sin(t * 0.4) * (speakingRef.current ? 0.08 : 0.03);

      const nodAmp = listeningRef.current ? 0.045 : 0.018;
      headGroup.rotation.x = Math.sin(t * (listeningRef.current ? 2.1 : 1.1)) * nodAmp + (speakingRef.current ? -0.02 : 0);
      headGroup.rotation.y = Math.sin(t * 0.65) * 0.06 + (speakingRef.current ? Math.sin(t * 0.5) * 0.04 : 0);

      // Expressive blinks every ~3.4s
      const blinkActive = t >= nextBlink && t <= nextBlink + 0.15;
      if (t > nextBlink + 0.16) {
        nextBlink = t + 2.6 + Math.random() * 2.5;
      }
      const lidRot = blinkActive ? 0.65 : -0.45;
      leftEye.lid.rotation.x = THREE.MathUtils.lerp(leftEye.lid.rotation.x, lidRot, 0.45);
      rightEye.lid.rotation.x = THREE.MathUtils.lerp(rightEye.lid.rotation.x, lidRot, 0.45);

      // Subtle eye-contact micro-saccade
      const gazeX = Math.sin(t * 0.8) * 0.004;
      leftEye.iris.position.x = gazeX;
      rightEye.iris.position.x = gazeX;

      // Lipsync jaw openness
      const targetMouth = speakingRef.current ? mouthEnergyRef.current : 0.02;
      smoothedMouth = THREE.MathUtils.lerp(smoothedMouth, targetMouth, 0.38);
      jawGroup.position.y = -0.2 - smoothedMouth * 0.055;
      jawGroup.scale.x = 1 - smoothedMouth * 0.14;
      leftBrow.position.y = 0.16 + smoothedMouth * 0.012;
      rightBrow.position.y = 0.16 + smoothedMouth * 0.012;

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", handleResize);
      renderer.dispose();
    };
  }, [mouthEnergyRef]);

  if (webglFailed) {
    return (
      <div
        style={{
          width: "100%",
          height: "100%",
          background: "radial-gradient(circle at 50% 38%, #182236 0%, #090b12 72%)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: "14px",
        }}
      >
        <div
          style={{
            width: "132px",
            height: "132px",
            borderRadius: "50%",
            border: `2px solid ${isSpeaking ? "#00d4b8" : "rgba(255,255,255,0.14)"}`,
            boxShadow: isSpeaking ? "0 0 36px rgba(0, 212, 184, 0.35)" : "0 12px 30px rgba(0,0,0,0.5)",
            background: "linear-gradient(145deg, #1b2436, #0d111a)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            transition: "all 180ms ease",
          }}
        >
          <User size={54} color={isSpeaking ? "#00d4b8" : "#94a3b8"} />
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", gap: "4px", height: "20px" }}>
          {[0.4, 0.75, 1, 0.85, 0.55, 0.9, 0.45].map((mult, idx) => (
            <span
              key={idx}
              style={{
                width: "4px",
                height: `${Math.max(4, Math.round((isSpeaking ? 18 : 5) * mult))}px`,
                borderRadius: "99px",
                background: idx % 2 === 0 ? "#00d4b8" : "#ffb700",
                transition: "height 100ms ease",
              }}
            />
          ))}
        </div>
      </div>
    );
  }

  return <div ref={mountRef} style={{ width: "100%", height: "100%" }} />;
}

/**
 * Unified 1-on-1 Real-Time Interview Video Call Stage:
 *  - Mode A (`tavus_webrtc`): Connects to a live Daily/Tavus WebRTC room with real remote replica video & audio tracks
 *    and listens for Tavus `conversation.utterance` / `conversation.tool_call` / speaking events.
 *  - Mode B (`local_realtime`): Connects via WebSocket (`/api/v1/ws/interview/{sessionId}`) with hands-free
 *    WebAudio VAD silence detection, instant barge-in interruption, Three.js eye-contact/lip-sync human avatar,
 *    and streaming Edge-TTS audio playback.
 */
export function LiveAvatarCall({
  sessionId,
  mode,
  conversationUrl,
  wsUrl,
  personaTitle,
  targetRole,
  voice,
  openingMessage,
  portraitUrl,
  isMicOn,
  isCamOn,
  isAiMuted,
  showCaptions,
  codeValue,
  codeStdout,
  queuedCandidateContext,
  isRefreshingPortrait = false,
  onRefreshPortrait,
  onConsumeQueuedContext,
  onTranscriptUpdate,
  onPhaseChange,
  onVisualDirective,
  onMetricsUpdate,
  onAiSpeakingChange,
}: LiveAvatarCallProps) {
  const [aiCaption, setAiCaption] = useState<string>(openingMessage);
  const [candidateCaption, setCandidateCaption] = useState<string>("");
  const [isAiSpeaking, setIsAiSpeaking] = useState<boolean>(false);
  const [isListeningSpeech, setIsListeningSpeech] = useState<boolean>(false);
  const [isProcessingTurn, setIsProcessingTurn] = useState<boolean>(false);
  const [remoteConnected, setRemoteConnected] = useState<boolean>(false);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const dailyCallRef = useRef<DailyCall | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const timersRef = useRef<number[]>([]);
  const mouthEnergyRef = useRef<number>(0.04);
  const isAiSpeakingRef = useRef<boolean>(false);

  // Hands-free VAD + speech buffer refs
  const speechBufferRef = useRef<string>("");
  const recognitionRef = useRef<any>(null);
  const silenceTimerRef = useRef<number | null>(null);
  const vadRafRef = useRef<number | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const aiStoppedAtRef = useRef<number>(Date.now());

  // Metrics accumulators
  const metricsRef = useRef({
    spokenWords: 0,
    fillerCount: 0,
    fillerBreakdown: {} as Record<string, number>,
    totalTurns: 0,
    latencySumMs: 0,
    firstWordAt: 0,
  });

  const lipsync = useMemo(() => new LipsyncEn(), []);

  const updateAiSpeaking = useCallback(
    (speaking: boolean) => {
      isAiSpeakingRef.current = speaking;
      setIsAiSpeaking(speaking);
      onAiSpeakingChange?.(speaking);
      if (!speaking) {
        aiStoppedAtRef.current = Date.now();
        mouthEnergyRef.current = 0.03;
      }
    },
    [onAiSpeakingChange]
  );

  const stopAiSpeech = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    updateAiSpeaking(false);
  }, [updateAiSpeaking]);

  const recordCandidateDelivery = useCallback(
    (text: string) => {
      const lower = text.toLowerCase();
      const words = lower.split(/\s+/).filter(Boolean);
      if (!words.length) return;

      const m = metricsRef.current;
      if (!m.firstWordAt) m.firstWordAt = Date.now();
      m.spokenWords += words.length;
      m.totalTurns += 1;
      const turnLatency = Math.min(8000, Math.max(350, Date.now() - aiStoppedAtRef.current));
      m.latencySumMs += turnLatency;

      FILLER_TERMS.forEach((term) => {
        const matches = lower.match(new RegExp(`\\b${term}\\b`, "gi"));
        if (matches) {
          m.fillerBreakdown[term] = (m.fillerBreakdown[term] || 0) + matches.length;
          m.fillerCount += matches.length;
        }
      });

      const elapsedMins = Math.max(0.25, (Date.now() - m.firstWordAt) / 60000);
      const wpm = Math.max(85, Math.min(220, Math.round(m.spokenWords / elapsedMins)));
      const fillerRatio = m.fillerCount / Math.max(1, m.spokenWords);
      const clarityScore = Math.max(45, Math.min(98, Math.round(96 - fillerRatio * 280 - (wpm < 105 || wpm > 175 ? 10 : 0))));

      onMetricsUpdate({
        spokenWords: m.spokenWords,
        wpm,
        fillerCount: m.fillerCount,
        fillerBreakdown: { ...m.fillerBreakdown },
        avgResponseLatencyMs: Math.round(m.latencySumMs / Math.max(1, m.totalTurns)),
        clarityScore,
      });
    },
    [onMetricsUpdate]
  );

  const speakAiReply = useCallback(
    async (text: string, preloadedAudioUrl?: string | null, preloadedCues?: Array<{ word: string; offset_ms: number }>) => {
      if (!text.trim() || isAiMuted) {
        setAiCaption(text);
        return;
      }
      stopAiSpeech();
      setAiCaption(text);
      updateAiSpeaking(true);

      const scheduleVisemes = (word: string, baseOffsetMs: number) => {
        const processed = lipsync.preProcessText(word);
        const vis = lipsync.wordsToVisemes(processed);
        vis.visemes.forEach((v: string, idx: number) => {
          const id = window.setTimeout(() => {
            mouthEnergyRef.current = VISEME_OPENNESS[v] ?? 0.35;
          }, baseOffsetMs + Math.round((vis.times[idx] || idx) * 75));
          timersRef.current.push(id);
        });
      };

      try {
        let audioUrl = preloadedAudioUrl;
        let cues = preloadedCues || [];
        if (audioUrl === undefined) {
          const res = await synthesizeSpeechApi(text.slice(0, 950), "+0%", voice);
          audioUrl = res.audio_data_url;
          cues = res.word_cues;
        }

        if (audioUrl) {
          const audio = new Audio(audioUrl);
          audioRef.current = audio;
          cues.forEach((cue) => scheduleVisemes(cue.word, cue.offset_ms));
          audio.onended = () => updateAiSpeaking(false);
          await audio.play();
          return;
        }
      } catch {
        // Browser speech synthesis fallback below
      }

      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        const utter = new SpeechSynthesisUtterance(text.slice(0, 950));
        utter.rate = 1.03;
        text.split(/\s+/).filter(Boolean).forEach((w, idx) => scheduleVisemes(w, idx * 310));
        utter.onend = () => updateAiSpeaking(false);
        window.speechSynthesis.speak(utter);
      } else {
        updateAiSpeaking(false);
      }
    },
    [isAiMuted, lipsync, stopAiSpeech, updateAiSpeaking, voice]
  );

  // Trigger AI speaking on initial mount in local mode
  useEffect(() => {
    if (mode === "local_realtime" && openingMessage) {
      speakAiReply(openingMessage);
    }
    return () => stopAiSpeech();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  // =========================================================================
  // MODE A: TAVUS WEBRTC (DAILY CALL OBJECT + CVI EVENTS)
  // =========================================================================
  useEffect(() => {
    if (mode !== "tavus_webrtc" || !conversationUrl) return;

    const call = DailyIframe.createCallObject({
      audioSource: true,
      videoSource: true,
    });
    dailyCallRef.current = call;

    const handleTrackStarted = (ev: any) => {
      const track = ev?.track as MediaStreamTrack | undefined;
      if (!track || !ev?.participant) return;
      if (ev.participant.local && track.kind === "video" && localVideoRef.current) {
        localVideoRef.current.srcObject = new MediaStream([track]);
      } else if (!ev.participant.local) {
        setRemoteConnected(true);
        if (track.kind === "video" && remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = new MediaStream([track]);
        } else if (track.kind === "audio" && remoteAudioRef.current) {
          remoteAudioRef.current.srcObject = new MediaStream([track]);
          remoteAudioRef.current.play().catch(() => {});
        }
      }
    };

    const handleAppMessage = (ev: any) => {
      const data = ev?.data;
      if (!data || typeof data !== "object") return;
      const evtType = data.event_type;
      const props = data.properties || {};

      if (evtType === "conversation.started_speaking" && props.role === "replica") {
        updateAiSpeaking(true);
      } else if (evtType === "conversation.stopped_speaking" && props.role === "replica") {
        updateAiSpeaking(false);
      } else if (evtType === "conversation.utterance" || evtType === "conversation.utterance.streaming") {
        const text = String(props.speech || props.text || "");
        if (!text) return;
        if (props.role === "replica") {
          setAiCaption(text);
          if (evtType === "conversation.utterance") {
            onTranscriptUpdate({ role: "interviewer", text });
          }
        } else if (props.role === "user") {
          setCandidateCaption(text);
          if (evtType === "conversation.utterance") {
            recordCandidateDelivery(text);
            onTranscriptUpdate({ role: "candidate", text });
            setCandidateCaption("");
          }
        }
      } else if (evtType === "conversation.tool_call" && props.arguments) {
        // Mirror Magic Canvas tool calls pushed mid-call by Tavus LLM
        try {
          const parsed = typeof props.arguments === "string" ? JSON.parse(props.arguments) : props.arguments;
          if (parsed?.mode) {
            onVisualDirective(parsed as VisualDirective);
          }
        } catch {
          // Ignore malformed tool payload
        }
      }
    };

    call.on("track-started", handleTrackStarted);
    call.on("app-message", handleAppMessage);
    call.join({ url: conversationUrl }).catch((err) => {
      console.warn("Daily join failed:", err);
    });

    return () => {
      call.off("track-started", handleTrackStarted);
      call.off("app-message", handleAppMessage);
      call.leave().catch(() => {});
      call.destroy().catch(() => {});
      dailyCallRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, conversationUrl]);

  // Sync Mic / Cam toggles to Daily WebRTC when active
  useEffect(() => {
    if (mode !== "tavus_webrtc" || !dailyCallRef.current) return;
    try {
      dailyCallRef.current.setLocalAudio(isMicOn);
      dailyCallRef.current.setLocalVideo(isCamOn);
    } catch {
      // Call still joining
    }
  }, [mode, isMicOn, isCamOn]);

  // =========================================================================
  // MODE B: LOCAL REAL-TIME WEBSOCKET + WEBAUDIO VAD + BARGE-IN
  // =========================================================================
  const submitCandidateTurn = useCallback(
    async (spokenText: string) => {
      const clean = spokenText.trim();
      if (!clean || isProcessingTurn) return;

      setIsProcessingTurn(true);
      setCandidateCaption("");
      speechBufferRef.current = "";
      recordCandidateDelivery(clean);
      onTranscriptUpdate({ role: "candidate", text: clean });

      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            action: "transcript_turn",
            text: clean,
            code_submission: codeValue,
            code_output: codeStdout,
          })
        );
        return;
      }

      // REST fallback if WS disconnected momentarily
      try {
        const res = await sendInterviewTurnApi({
          session_id: sessionId,
          message: clean,
          code_submission: codeValue,
          code_output: codeStdout,
        });
        onPhaseChange(res.phase, res.phase_label);
        if (res.visual_directive) onVisualDirective(res.visual_directive);
        onTranscriptUpdate({ role: "interviewer", text: res.interviewer_reply, signalNote: res.signal_note });
        speakAiReply(res.interviewer_reply);
      } finally {
        setIsProcessingTurn(false);
      }
    },
    [
      codeStdout,
      codeValue,
      isProcessingTurn,
      onPhaseChange,
      onTranscriptUpdate,
      onVisualDirective,
      recordCandidateDelivery,
      sessionId,
      speakAiReply,
    ]
  );

  // Send visual/code context clicked from Magic Canvas automatically
  useEffect(() => {
    if (queuedCandidateContext?.trim()) {
      submitCandidateTurn(queuedCandidateContext);
      onConsumeQueuedContext?.();
    }
  }, [onConsumeQueuedContext, queuedCandidateContext, submitCandidateTurn]);

  useEffect(() => {
    if (mode !== "local_realtime" || !sessionId) return;

    const baseHttp = getApiBaseUrl();
    const baseWs = baseHttp.replace(/^http:/, "ws:").replace(/^https:/, "wss:");
    const fullWsUrl = `${baseWs}${wsUrl || `/api/v1/ws/interview/${sessionId}`}`;
    const ws = new WebSocket(fullWsUrl);
    wsRef.current = ws;

    ws.onmessage = (evt) => {
      try {
        const packet = JSON.parse(evt.data);
        const evtType = packet.type || packet.event;
        const payload = packet.payload || packet.data;
        if (evtType === "interviewer_reply" && payload) {
          const d = payload;
          setIsProcessingTurn(false);
          onPhaseChange(d.phase, d.phase_label);
          if (d.visual_directive) onVisualDirective(d.visual_directive);
          onTranscriptUpdate({
            role: "interviewer",
            text: d.interviewer_reply,
            signalNote: d.signal_note,
          });
          speakAiReply(d.interviewer_reply, d.audio_data_url, d.word_cues);
        } else if (evtType === "interrupted") {
          setIsProcessingTurn(false);
        }
      } catch {
        // Ignore malformed frame
      }
    };

    return () => {
      ws.close();
      wsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, sessionId, wsUrl]);

  // Local Camera & Hands-Free VAD Microphone Pipeline (Local Mode)
  useEffect(() => {
    if (mode !== "local_realtime" || !sessionId) return;

    let cancelled = false;
    let audioCtx: AudioContext | null = null;

    const setupMedia = async () => {
      if (!navigator.mediaDevices?.getUserMedia) return;
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: isCamOn ? { width: { ideal: 1280 }, height: { ideal: 720 } } : false,
          audio: isMicOn
            ? { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
            : false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        mediaStreamRef.current = stream;
        if (localVideoRef.current && isCamOn) {
          localVideoRef.current.srcObject = stream;
        }

        if (isMicOn && stream.getAudioTracks().length > 0) {
          const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          audioCtx = new Ctx();
          const source = audioCtx.createMediaStreamSource(stream);
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 512;
          source.connect(analyser);
          const dataArray = new Uint8Array(analyser.frequencyBinCount);

          const monitorVad = () => {
            if (cancelled) return;
            analyser.getByteTimeDomainData(dataArray);
            let sum = 0;
            for (let i = 0; i < dataArray.length; i++) {
              const v = (dataArray[i] - 128) / 128;
              sum += v * v;
            }
            const rms = Math.sqrt(sum / dataArray.length);
            if (rms > 0.032) {
              // Instant barge-in if user starts speaking over AI
              if (isAiSpeakingRef.current) {
                stopAiSpeech();
                wsRef.current?.send(JSON.stringify({ action: "interrupt" }));
              }
              if (silenceTimerRef.current) {
                window.clearTimeout(silenceTimerRef.current);
                silenceTimerRef.current = null;
              }
            }
            vadRafRef.current = requestAnimationFrame(monitorVad);
          };
          vadRafRef.current = requestAnimationFrame(monitorVad);
        }
      } catch {
        // Mic/cam denied — silent fallback
      }
    };

    setupMedia();

    // Continuous Web Speech API recognition + 1.35s natural silence auto-dispatch
    const SpeechRec =
      typeof window !== "undefined"
        ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
        : null;

    if (SpeechRec && isMicOn) {
      try {
        const rec = new SpeechRec();
        rec.lang = "en-US";
        rec.interimResults = true;
        rec.continuous = true;
        rec.onstart = () => setIsListeningSpeech(true);
        rec.onend = () => {
          setIsListeningSpeech(false);
          if (!cancelled && isMicOn) {
            try {
              rec.start();
            } catch {}
          }
        };
        rec.onresult = (event: any) => {
          let interim = "";
          for (let i = event.resultIndex; i < event.results.length; ++i) {
            const seg = event.results[i][0].transcript;
            if (event.results[i].isFinal) {
              speechBufferRef.current = `${speechBufferRef.current} ${seg}`.trim();
              if (isAiSpeakingRef.current) {
                stopAiSpeech();
                wsRef.current?.send(JSON.stringify({ action: "interrupt" }));
              }
            } else {
              interim += seg;
            }
          }
          setCandidateCaption(`${speechBufferRef.current} ${interim}`.trim());

          // Reset auto-send silence timer whenever new speech arrives
          if (silenceTimerRef.current) {
            window.clearTimeout(silenceTimerRef.current);
          }
          if (speechBufferRef.current.length > 2) {
            silenceTimerRef.current = window.setTimeout(() => {
              const readyText = speechBufferRef.current.trim();
              if (readyText && !isProcessingTurn) {
                submitCandidateTurn(readyText);
              }
            }, 1350);
          }
        };
        recognitionRef.current = rec;
        rec.start();
      } catch {}
    }

    return () => {
      cancelled = true;
      if (vadRafRef.current) cancelAnimationFrame(vadRafRef.current);
      if (silenceTimerRef.current) window.clearTimeout(silenceTimerRef.current);
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {}
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
      }
      if (audioCtx) {
        audioCtx.close().catch(() => {});
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, sessionId, isMicOn, isCamOn]);

  return (
    <div style={{ position: "relative", width: "100%", height: "100%", borderRadius: "16px", overflow: "hidden", background: "#07090f", border: "1px solid var(--border)" }}>
      {/* Primary Full-Height Interviewer Video Stage */}
      {mode === "tavus_webrtc" ? (
        <div style={{ width: "100%", height: "100%", position: "relative", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
          />
          <audio ref={remoteAudioRef} autoPlay />
          {!remoteConnected && (
            <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "10px", background: "#090b12" }}>
              <div className="pulse-live-dot" style={{ width: "12px", height: "12px" }} />
              <span style={{ fontSize: "0.9rem", color: "var(--fg-muted)" }}>Connecting live WebRTC interviewer…</span>
            </div>
          )}
        </div>
      ) : portraitUrl ? (
        <div
          style={{
            width: "100%",
            height: "100%",
            position: "relative",
            background: "#090b12",
            overflow: "hidden",
            boxShadow: isAiSpeaking ? "inset 0 0 0 2px rgba(0,212,184,0.45)" : "none",
            transition: "box-shadow 180ms ease",
          }}
        >
          <img
            src={portraitUrl}
            alt={personaTitle}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              objectPosition: "center 22%",
              transform: isAiSpeaking ? "scale(1.022)" : "scale(1)",
              transition: "transform 260ms ease",
              filter: isAiSpeaking ? "brightness(1.05)" : "brightness(0.95)",
            }}
          />
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: "linear-gradient(180deg, rgba(7,9,15,0.22) 0%, transparent 45%, rgba(7,9,15,0.72) 100%)",
              pointerEvents: "none",
            }}
          />
          {onRefreshPortrait && (
            <button
              type="button"
              onClick={onRefreshPortrait}
              disabled={isRefreshingPortrait}
              className="btn"
              style={{
                position: "absolute",
                top: "14px",
                right: "14px",
                padding: "4px 10px",
                fontSize: "0.72rem",
                borderRadius: "999px",
                background: "rgba(8, 10, 16, 0.78)",
              }}
            >
              <RefreshCw size={11} /> {isRefreshingPortrait ? "Refreshing…" : "Refresh Avatar"}
            </button>
          )}
          <div
            style={{
              position: "absolute",
              bottom: showCaptions ? "86px" : "18px",
              left: "50%",
              transform: "translateX(-50%)",
              display: "flex",
              alignItems: "flex-end",
              gap: "4px",
              height: "20px",
              pointerEvents: "none",
            }}
          >
            {[0.38, 0.72, 1, 0.85, 0.56, 0.9, 0.42].map((mult, idx) => (
              <span
                key={idx}
                style={{
                  width: "4px",
                  height: `${Math.max(4, Math.round((isAiSpeaking ? 18 : 4) * mult))}px`,
                  borderRadius: "99px",
                  background: idx % 2 === 0 ? "#00d4b8" : "#ffb700",
                  transition: "height 110ms ease-out",
                }}
              />
            ))}
          </div>
        </div>
      ) : (
        <ThreeHumanHost
          mouthEnergyRef={mouthEnergyRef}
          isSpeaking={isAiSpeaking}
          isListening={!isAiSpeaking && (isListeningSpeech || !isProcessingTurn)}
          seed={`${personaTitle}:${targetRole}`}
        />
      )}

      {/* Subtle Interviewer Identity Pill */}
      <div
        style={{
          position: "absolute",
          top: "14px",
          left: "14px",
          display: "inline-flex",
          alignItems: "center",
          gap: "8px",
          padding: "5px 12px",
          borderRadius: "999px",
          background: "rgba(8, 10, 16, 0.78)",
          backdropFilter: "blur(12px)",
          border: "1px solid rgba(255,255,255,0.08)",
          fontSize: "0.76rem",
          color: "#f8fafc",
        }}
      >
        <span
          style={{
            width: "7px",
            height: "7px",
            borderRadius: "50%",
            background: isAiSpeaking ? "#00d4b8" : isProcessingTurn ? "#ffb700" : "#64748b",
            boxShadow: isAiSpeaking ? "0 0 8px #00d4b8" : "none",
          }}
        />
        <span>{personaTitle}</span>
        {targetRole && <span style={{ color: "var(--fg-dim)" }}>• {targetRole}</span>}
      </div>

      {/* Mirrored Candidate Self-View PiP (Bottom-Right) */}
      <div
        style={{
          position: "absolute",
          right: "16px",
          bottom: "16px",
          width: "210px",
          height: "140px",
          borderRadius: "14px",
          overflow: "hidden",
          background: "#0d1018",
          border: "1.5px solid rgba(255,255,255,0.14)",
          boxShadow: "0 14px 30px rgba(0,0,0,0.65)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {isCamOn ? (
          <video ref={localVideoRef} autoPlay playsInline muted className="candidate-mirror-video" />
        ) : (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "6px", color: "var(--fg-dim)" }}>
            <User size={24} />
            <span style={{ fontSize: "0.72rem" }}>Camera off</span>
          </div>
        )}
        <div
          style={{
            position: "absolute",
            bottom: "8px",
            left: "8px",
            display: "inline-flex",
            alignItems: "center",
            gap: "5px",
            padding: "3px 8px",
            borderRadius: "999px",
            background: "rgba(5, 7, 12, 0.78)",
            fontSize: "0.68rem",
            color: "#e2e8f0",
          }}
        >
          {isMicOn ? <Mic size={10} color="#00d4b8" /> : <MicOff size={10} color="#ef4444" />}
          <span>You</span>
        </div>
      </div>

      {/* Clean Closed Captions Overlay (Bottom-Left) */}
      {showCaptions && (aiCaption || candidateCaption) && (
        <div
          style={{
            position: "absolute",
            left: "16px",
            right: "242px",
            bottom: "16px",
            display: "flex",
            flexDirection: "column",
            gap: "6px",
            pointerEvents: "none",
          }}
        >
          {aiCaption && (
            <div
              style={{
                padding: "10px 14px",
                borderRadius: "12px",
                background: "rgba(8, 10, 16, 0.84)",
                backdropFilter: "blur(14px)",
                border: "1px solid rgba(255,255,255,0.08)",
                color: "#f8fafc",
                fontSize: "0.86rem",
                lineHeight: 1.45,
                maxWidth: "720px",
              }}
            >
              {aiCaption}
            </div>
          )}
          {candidateCaption && (
            <div
              style={{
                padding: "6px 12px",
                borderRadius: "10px",
                background: "rgba(0, 212, 184, 0.14)",
                border: "1px solid rgba(0, 212, 184, 0.28)",
                color: "#ccfbf1",
                fontSize: "0.8rem",
                maxWidth: "600px",
              }}
            >
              You: {candidateCaption}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
