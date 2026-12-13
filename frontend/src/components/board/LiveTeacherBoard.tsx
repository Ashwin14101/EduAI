"use client";

import React, {
  useEffect,
  useRef,
  useState,
  useCallback,
  useMemo,
  Suspense,
  lazy,
} from "react";
import * as THREE from "three";
import { UnrealBloomPass } from "@/lib/postprocess";
import { useCrazy3D } from "@/hooks/useCrazy3D";
import { createNeonCubeMaterial, createNeonLineMaterial, createGridMaterial, Crazy3DChaos } from "@/components/board/Crazy3DChaos";
import { Advanced3DVisuals, Advanced3DVisualsWrapper } from "@/components/board/Advanced3DVisuals";
import type { ExcalidrawImperativeAPI, ExcalidrawProps } from "@excalidraw/excalidraw/types";
import "@excalidraw/excalidraw/index.css";
import type { ExcalidrawElement, ExcalidrawFreeDrawElement, ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types";
import type { AppState, BinaryFiles } from "@excalidraw/excalidraw/types";
import { buildTeacherBoardSkeletons, BoardLessonInput } from "@/lib/excalidrawBoardBuilder";
import { BoardStepRenderer } from "@/components/board/BoardStepRenderer";
import { useBoardStepController, type Act } from "@/hooks/useBoardStepController";
import { TutorCharacter3D as ThreeHumanHost } from "@/components/avatar/TutorCharacter3D";
import { Floating3DVisualCards } from "@/components/board/Floating3DVisualCards";

// EduAI design system: production-grade aesthetic tokens
// --fg: primary foreground, --fg-muted: secondary text, --border-strong: form/element borders
// --bg-primary: main card/panel bg, --bg-secondary: subtle overlay/bg, --accent-teal: primary accent
// --accent-amber: secondary accent for highlights/CTA, used with clsx for conditional classes

// LocalPoint is internal to excalidraw, use tuple type instead
type LocalPoint = [number, number];

interface BoardStroke {
  turn_epoch: number;
  stroke: {
    tool: "pen" | "latex" | "shape" | "eraser" | "highlighter" | "text" | "line" | "arrow" | "rectangle" | "ellipse" | "freedraw";
    id: string;
    points?: Array<{ x: number; y: number; pressure: number; t: number }>;
    latex?: string;
    text?: string;
    x?: number;
    y?: number;
    x2?: number;
    y2?: number;
    width?: number;
    height?: number;
    shape_type?: "svg";
    svg?: string;
    color: string;
    layer: string;
    line_number?: number;
  };
  voice_text?: string;
}

interface BeatStartPayload {
  act_number: number;
  beat_number: number;
  title: string;
  concept: string;
  estimated_duration_sec: number;
}

interface CoursePlannedPayload {
  topic: string;
  persona: string;
  mode: string;
  total_acts: number;
  estimated_minutes: number;
  acts: Array<{
    act_number: number;
    title: string;
    beats: number;
  }>;
}

interface DoubtResolvedPayload {
  question: string;
  explanation: string;
  board_strokes: BoardStroke[];
  confidence: number;
  socratic_hint: string;
}

export interface BoardLessonPayload {
  lessonId?: string;
  topic?: string;
  subtitle?: string;
  overview?: string;
  keyFormulaLatex?: string;
  lines?: any[];
  mermaidDiagram?: string;
  pythonCode?: string;
  checkpointQuestion?: string;
  boardSvg?: string;
  act_number?: number;
  beat_number?: number;
  title?: string;
  concept?: string;
}

interface LiveTeacherBoardProps {
  sessionId: string;
  lesson?: BoardLessonPayload | null;
  personaSlug?: string;
  personaName?: string;
  personaVoice?: string;
  activePackId?: string;
  /** Acts already compiled from an upload; the step controller uses these instead of fetching. */
  initialActs?: Act[];
  autoPlay?: boolean;
  playbackSpeed?: number;
  pinnedLatex?: string;
  externalMermaid?: { id: number; diagram: string } | null;
  height?: string;
  onActiveSpokenText?: (text: string) => void;
  onLessonFinished?: () => void;
  onOpenSketchQuery?: (payload: { question: string }) => void;
  onVoiceText?: (text: string) => void; // Callback for TTS playback
  onBeatStart?: (payload: BeatStartPayload) => void;
  onCoursePlanned?: (payload: CoursePlannedPayload) => void;
  onDoubtResolved?: (payload: DoubtResolvedPayload) => void;
  onInterrupt?: () => void;
  onConnected?: (epoch: number) => void;
}

export const LiveTeacherBoard: React.FC<LiveTeacherBoardProps> = ({
  sessionId,
  lesson,
  personaSlug,
  personaName,
  personaVoice,
  activePackId,
  initialActs,
  autoPlay = true,
  playbackSpeed = 1,
  pinnedLatex,
  externalMermaid,
  height = "100%",
  onActiveSpokenText,
  onLessonFinished,
  onOpenSketchQuery,
  onVoiceText,
  onBeatStart,
  onCoursePlanned,
  onDoubtResolved,
  onInterrupt,
  onConnected,
}) => {
  const [connected, setConnected] = useState(false);
  const [currentEpoch, setCurrentEpoch] = useState(0);
  const [lectureState, setLectureState] = useState<{
    active: boolean;
    topic: string;
    persona: string;
    mode: string;
    act: number;
    beat: number;
    totalActs: number;
  }>({
    active: false,
    topic: "",
    persona: "socratic_mentor",
    mode: "lecture_board",
    act: 0,
    beat: 0,
    totalActs: 0,
  });
  const mouthEnergyRef = useRef<number>(0.6);
  const [isAiSpeaking, setIsAiSpeaking] = useState<boolean>(true);
  const [lastAckedSeq, setLastAckedSeq] = useState(0);
  const [showStartModal, setShowStartModal] = useState(false);
  const [renderMode, setRenderMode] = useState<"board_step" | "excalidraw">("board_step");

  // 3D Canvas ref for Crazy3DChaos
  const crazy3DCanvasRef = useRef<HTMLCanvasElement>(null);

  // Lesson lines from the tutor become board acts, so the step board shows THIS lesson.
  // Without lines (or an uploaded pack) the controller stays idle instead of loading a default course.
  const lessonActs = useMemo<Act[]>(() => {
    const lessonLines: any[] = (lesson?.lines as any[]) ?? [];
    if (lessonLines.length === 0) return [];
    return [
      {
        act_number: 1,
        title: lesson?.title || lesson?.topic || "Lesson",
        beats: lessonLines.map((line: any, i: number) => ({
          beat_number: i + 1,
          title: "",
          narration: String(line.spoken_line || line.what_is_what || line.content || ""),
          ops: [
            ...(line.content ? [{ op: "write", id: `l${i}-text`, x: 0, y: 0, text: String(line.content) }] : []),
            ...(line.board_latex ? [{ op: "latex", id: `l${i}-latex`, x: 0, y: 0, latex: String(line.board_latex) }] : []),
          ],
          pause_after: !autoPlay,
          math_validated: true,
        })),
        page: 1,
        source_file: "lecture",
        total_beats: lessonLines.length,
      } as Act,
    ];
  }, [lesson, autoPlay]);

  // Board step controller for AI-generated step-by-step rendering
  const boardStepController = useBoardStepController({
    packId: activePackId || "",
    sessionId: sessionId || "default-session",
    autoPlay,
    playbackSpeed,
    personaVoice,
    initialActs: initialActs ?? (lessonActs.length > 0 ? lessonActs : undefined),
    onSpokenLine: onActiveSpokenText,
    onActFinished: onLessonFinished,
    onBeatStarted: (beat) => {
      setIsAiSpeaking(true);
      mouthEnergyRef.current = 0.65;
      console.log(`📋 Beat started: ${beat.beat_number} - ${beat.narration.substring(0, 50)}`);
    },
    onBeatCompleted: (beat) => {
      mouthEnergyRef.current = 0.15;
      console.log(`✅ Beat completed: ${beat.beat_number}`);
    },
  });

  const visibleHistory = useMemo(() => {
    const act = boardStepController.acts[boardStepController.currentActNum];
    if (!act || act.beats.length === 0) return undefined;
    const upto = Math.min(act.beats.length, boardStepController.currentBeatNum + 1);
    return act.beats.slice(0, Math.max(1, upto));
  }, [boardStepController.acts, boardStepController.currentActNum, boardStepController.currentBeatNum]);

  const excalidrawAPI = useRef<ExcalidrawImperativeAPI | null>(null);

const setExcalidrawAPI = (api: ExcalidrawImperativeAPI) => {
  excalidrawAPI.current = api;
};
  const elementsRef = useRef<readonly ExcalidrawElement[]>([]);
  const appStateRef = useRef<AppState>({} as AppState);
  const filesRef = useRef<BinaryFiles>({});
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const strokeBufferRef = useRef<BoardStroke[]>([]);
  const processingStrokesRef = useRef(false);

  // Excalidraw event handlers
  const onChange = useCallback(
    (
      elements: readonly ExcalidrawElement[],
      appState: AppState,
      files: BinaryFiles
    ) => {
      elementsRef.current = elements;
      appStateRef.current = appState;
      filesRef.current = files;
    },
    []
  );

  // Apply a single stroke to Excalidraw
  const applyStroke = useCallback(
    (strokeData: BoardStroke["stroke"]) => {
      if (!excalidrawAPI.current) return;

      const { tool, id, points, latex, x, y, width, height, shape_type, svg, color, layer } =
        strokeData;
      const now = Date.now();
      const seed = Math.floor(Math.random() * 1000000);
      const versionNonce = Math.floor(Math.random() * 1000000);

      const baseElement = {
        id,
        x: 0,
        y: 0,
        strokeColor: color,
        backgroundColor: "transparent",
        fillStyle: "solid" as const,
        strokeWidth: 2.5,
        strokeStyle: "solid" as const,
        roughness: 1,
        opacity: 100,
        width: 0,
        height: 0,
        angle: 0,
        seed,
        version: 1,
        versionNonce,
        isDeleted: false,
        boundElements: null,
        updated: now,
        link: null,
        locked: false,
        groupIds: [] as readonly string[],
        frameId: null,
        index: null,
        customData: { layer, line_number: strokeData.line_number },
      };

      switch (tool) {
        case "pen": {
          if (!points || points.length < 2) return;
          const firstPoint = points[0];
          const element = {
            ...baseElement,
            type: "freedraw" as const,
            x: firstPoint.x,
            y: firstPoint.y,
            points: points.map((p) => [p.x - firstPoint.x, p.y - firstPoint.y] as LocalPoint),
            pressures: points.map(() => 1),
            simulatePressure: false,
            lastCommittedPoint: null,
            roundness: { type: 2 as const },
            strokeWidth: 2.5,
          };
          excalidrawAPI.current.updateScene({ elements: [element as any], appState: {} });
          break;
        }

        case "latex": {
          if (!latex || x === undefined || y === undefined) return;
          const element = {
            ...baseElement,
            type: "text" as const,
            x,
            y,
            width: 300,
            height: 60,
            strokeWidth: 1,
            roundness: null,
            fontSize: 24,
            fontFamily: 4,
            text: `$${latex}$`,
            rawText: `$${latex}$`,
            textAlign: "left" as const,
            verticalAlign: "top" as const,
            containerId: null,
            originalText: `$${latex}$`,
            autoResize: true,
            lineHeight: 1.25 as any,
            customData: { ...baseElement.customData, isLatex: true },
          };
          excalidrawAPI.current.updateScene({ elements: [element as any], appState: {} });
          break;
        }

        case "shape": {
          if (shape_type === "svg" && svg && x !== undefined && y !== undefined) {
            const element = {
              ...baseElement,
              type: "text" as const,
              x,
              y,
              width: width || 500,
              height: height || 400,
              strokeWidth: 1,
              roundness: null,
              fontSize: 12,
              fontFamily: 1,
              text: svg,
              rawText: svg,
              textAlign: "left" as const,
              verticalAlign: "top" as const,
              containerId: null,
              originalText: svg,
              autoResize: true,
              lineHeight: 1 as any,
              customData: { ...baseElement.customData, isSvg: true },
            };
            excalidrawAPI.current.updateScene({ elements: [element as any], appState: {} });
          }
          break;
        }
      }
    },
    []
  );

  // Process buffered strokes in order
  const processStrokeBuffer = useCallback(async () => {
    if (processingStrokesRef.current || strokeBufferRef.current.length === 0) return;
    if (!excalidrawAPI.current) return;

    processingStrokesRef.current = true;

    while (strokeBufferRef.current.length > 0) {
      const stroke = strokeBufferRef.current.shift();
      if (!stroke) continue;

      // Apply stroke to board
      applyStroke(stroke.stroke);

      // Trigger TTS if voice_text provided
      if (stroke.voice_text && onVoiceText) {
        onVoiceText(stroke.voice_text);
      }

      // Small delay for natural writing animation
      await new Promise((resolve) => setTimeout(resolve, 30));
    }

    processingStrokesRef.current = false;
  }, [applyStroke, onVoiceText]);

  // WebSocket message handler
  const handleMessage = useCallback(
    (data: any) => {
      const { type, payload, turn_epoch } = data;

      // Update epoch
      if (turn_epoch !== undefined) {
        setCurrentEpoch(turn_epoch);
      }

      switch (type) {
        case "connected":
          setConnected(true);
          if (onConnected) onConnected(turn_epoch || 0);
          break;

        case "course_planned":
          setLectureState((prev) => ({
            ...prev,
            active: true,
            topic: payload.topic || prev.topic || "Active Topic",
            persona: payload.persona || prev.persona || "socratic_mentor",
            mode: payload.mode || prev.mode || "lecture_board",
            act: 1,
            beat: 1,
            totalActs: payload.total_acts || 1,
          }));
          if (onCoursePlanned) onCoursePlanned(payload);
          break;

        case "beat_start":
          setLectureState((prev) => ({
            ...prev,
            act: payload.act_number,
            beat: payload.beat_number,
          }));
          if (onBeatStart) onBeatStart(payload);
          break;

        case "board_strokes":
          // Buffer all strokes for this beat for sequential rendering
          if (Array.isArray(payload.strokes)) {
            payload.strokes.forEach((stroke: BoardStroke["stroke"]) => {
              strokeBufferRef.current.push({
                turn_epoch: payload.turn_epoch,
                stroke,
              });
            });
            processStrokeBuffer();
          }
          break;

        case "board_step":
          // Board steps are now handled by the backend → frontend acts API
          // This case is for backward compatibility with legacy streaming
          console.log("[WebSocket] Received board_step message (legacy):", payload);
          break;

        case "beat_complete":
          setLectureState((prev) => ({
            ...prev,
            beat: prev.beat + 1,
          }));
          break;

        case "doubt_resolved":
          if (onDoubtResolved) onDoubtResolved(payload);
          break;

        case "interrupted":
          if (onInterrupt) onInterrupt();
          // Clear board for new content
          if (excalidrawAPI.current) {
            excalidrawAPI.current.resetScene();
          }
          break;

        case "mode_changed":
          setLectureState((prev) => ({
            ...prev,
            mode: payload.mode || prev.mode || "lecture_board",
          }));
          break;

        case "epoch_bumped":
          setCurrentEpoch(payload.turn_epoch);
          break;

        case "error":
          console.error("WebSocket error:", payload);
          break;

        default:
          console.log("Unhandled message type:", type, payload);
      }
    },
    [onVoiceText, onBeatStart, onCoursePlanned, onDoubtResolved, onInterrupt, onConnected, processStrokeBuffer]
  );

  // WebSocket connection
  const connect = useCallback(() => {
    const wsUrl = `${
      process.env.NEXT_PUBLIC_WS_URL ||
      (typeof window !== "undefined"
        ? `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${window.location.hostname}:8000`
        : "ws://localhost:8000")
    }/api/v1/ws/session/${sessionId}`;

    wsRef.current = new WebSocket(wsUrl);

    wsRef.current.onopen = () => {
      console.log("Lecture session WebSocket connected");
      setConnected(true);
      // Start the default course only when no uploaded material is attached.
      // With a material, the step controller shows its PDF acts instead.
      if (wsRef.current?.readyState === WebSocket.OPEN && !activePackId) {
        wsRef.current.send(
          JSON.stringify({
            action: "start_course",
            topic: lesson?.title || lesson?.topic || "Calculus & Linear Algebra",
            goal: "Master core engineering mathematics from first principles",
            depth: "comprehensive"
          })
        );
      }
    };

    wsRef.current.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        handleMessage(data);
      } catch (err) {
        console.error("Failed to parse WebSocket message:", err);
      }
    };

    wsRef.current.onclose = () => {
      setConnected(false);
      reconnectTimeoutRef.current = setTimeout(() => {
        connect();
      }, 3000);
    };

    wsRef.current.onerror = (error) => {
      // Suppress noisy React StrictMode connection drop logs
      if (wsRef.current?.readyState !== WebSocket.CLOSED) {
        console.warn("WebSocket status note:", error);
      }
    };
  }, [sessionId, handleMessage]);

  // Initialize connection
  useEffect(() => {
    connect();

    return () => {
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, [connect]);

  // Send action to server
  const sendAction = useCallback(
    (action: string, payload: Record<string, any> = {}) => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            action,
            ...payload,
            turn_epoch: currentEpoch,
          })
        );
      }
    },
    [currentEpoch]
  );

  // Public API for parent components
  const api = useMemo(
    () => ({
      startCourse: (topic: string, personaSlug?: string, mode?: string) =>
        sendAction("start_course", { topic, persona_slug: personaSlug, mode }),
      nextBeat: (actNumber?: number, beatNumber?: number) =>
        sendAction("next_beat", { act_number: actNumber, beat_number: beatNumber }),
      interrupt: (question?: string) =>
        sendAction("interrupt", { question }),
      resume: (lastSeq?: number) =>
        sendAction("resume", { last_acked_seq: lastSeq }),
      setMode: (mode: string) => sendAction("set_mode", { mode }),
      requestDoubt: (question: string) => sendAction("request_doubt", { question }),
      teachBackSubmit: (explanation: string) =>
        sendAction("teach_back_submit", { explanation }),
      bumpEpoch: () => sendAction("bump_epoch", {}),
    }),
    [sendAction]
  );

  // Expose API to parent via ref if needed
  useEffect(() => {
    // Could expose via context or parent ref
  }, [api]);

  // Synchronize incoming lesson content directly onto the Excalidraw chalkboard
  useEffect(() => {
    if (!lesson || !excalidrawAPI.current) return;

    let isMounted = true;
    (async () => {
      try {
        const { convertToExcalidrawElements } = await import("@excalidraw/excalidraw");
        if (!isMounted || !excalidrawAPI.current) return;

        const lessonInput: BoardLessonInput = {
          lessonId: lesson.lessonId || "live_lesson",
          title: lesson.title || lesson.topic || "Calculus Lesson",
          subtitle: lesson.subtitle,
          overview: lesson.overview,
          keyFormulaLatex: lesson.keyFormulaLatex,
          lines: lesson.lines || [],
          mermaidDiagram: lesson.mermaidDiagram,
          boardSvg: lesson.boardSvg,
          pythonCode: lesson.pythonCode,
          checkpointQuestion: lesson.checkpointQuestion,
        };

        const { skeletons } = buildTeacherBoardSkeletons({
          lesson: lessonInput,
          activeIdx: (lesson.lines?.length || 1) - 1,
          typedChars: 99999,
          boardCompleted: true,
          doubts: [],
          activeDoubtStep: null,
        });

        const excalElements = convertToExcalidrawElements(skeletons as any);
        const currentElements = excalidrawAPI.current.getSceneElements?.() || [];
        excalidrawAPI.current.updateScene({
          elements: [...currentElements, ...excalElements],
        });
        excalidrawAPI.current.scrollToContent?.(excalElements, { fitToContent: true });
      } catch (err) {
        console.warn("Failed to render lesson onto Excalidraw:", err);
      }
    })();

    return () => {
      isMounted = false;
    };
  }, [lesson]);

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        minHeight: "600px",
        background: "#1a1a2e",
        borderRadius: "8px",
        overflow: "hidden",
        position: "relative",
        border: "1px solid #2d2d44",
      }}
    >
      {/* Connection Status Bar */}
      <div
        style={{
          position: "absolute",
          top: 8,
          left: 8,
          right: 8,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          zIndex: 10,
          pointerEvents: "none",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            background: "rgba(0,0,0,0.6)",
            padding: "6px 12px",
            borderRadius: "20px",
            backdropFilter: "blur(8px)",
            pointerEvents: "auto",
          }}
        >
          <div
            style={{
              width: 8,
              height: 8,
              borderRadius: "50%",
              background: connected ? "#00d4b8" : "#ff4757",
              animation: connected ? "pulse 2s infinite" : "none",
            }}
          />
          <span style={{ color: "#fff", fontSize: 12, fontWeight: 500 }}>
            {connected ? "Live" : "Connecting..."}
          </span>
          {lectureState.active && (
            <>
              <span style={{ color: "#888", fontSize: 11 }}>|</span>
              <span style={{ color: "#ffb700", fontSize: 12, fontWeight: 600 }}>
                {lectureState.topic}
              </span>
              <span style={{ color: "#888", fontSize: 11 }}>|</span>
              <span style={{ color: "#00d4b8", fontSize: 12 }}>
                Act {lectureState.act} / {lectureState.totalActs} · Beat {lectureState.beat}
              </span>
              <span style={{ color: "#888", fontSize: 11 }}>|</span>
              <span style={{ color: "#a78bfa", fontSize: 11, textTransform: "capitalize" }}>
                {(lectureState.mode || "lecture_board").replace(/_/g, " ")}
              </span>
            </>
          )}
        </div>

        <div
          style={{
            display: "flex",
            gap: 6,
            background: "rgba(0,0,0,0.6)",
            padding: "6px",
            borderRadius: "12px",
            backdropFilter: "blur(8px)",
            pointerEvents: "auto",
          }}
        >
          <button
            onClick={() => setRenderMode(m => m === "board_step" ? "excalidraw" : "board_step")}
            title="Toggle Whiteboard Mode (Step AI vs Excalidraw)"
            style={{
              background: renderMode === "board_step" ? "#00d4b8" : "rgba(255,255,255,0.1)",
              border: "none",
              color: renderMode === "board_step" ? "#000" : "#fff",
              padding: "6px 12px",
              borderRadius: "8px",
              cursor: "pointer",
              fontSize: 11,
              fontWeight: 600,
              transition: "all 0.2s",
            }}
          >
            🎨 {renderMode === "board_step" ? "Step Board" : "Excalidraw"}
          </button>
          <button
            onClick={() => api.bumpEpoch()}
            title="Force epoch bump (interrupt)"
            style={{
              background: "transparent",
              border: "none",
              color: "#fff",
              padding: "6px 10px",
              borderRadius: "8px",
              cursor: "pointer",
              fontSize: 11,
              opacity: 0.8,
              transition: "opacity 0.2s",
            }}
            onMouseOver={(e) => (e.currentTarget.style.opacity = "1")}
            onMouseOut={(e) => (e.currentTarget.style.opacity = "0.8")}
          >
            ⚡ Epoch++
          </button>
        </div>
      </div>

      {/* Dual-Mode Board Renderer with Full 3D Immersion */}
      <div style={{ width: "100%", height: "100%", position: "relative", overflow: "hidden" }}>
        {/* LEFT 3D PANEL - Advanced particle field & holographic grid */}
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            bottom: 0,
            width: "20%",
            maxWidth: 300,
            minWidth: 200,
            zIndex: 1,
            pointerEvents: "none",
            opacity: 0.8,
          }}
        >
          <canvas
            ref={useRef<HTMLCanvasElement>(null)}
            style={{ width: "100%", height: "100%", display: "block" }}
          />
          <Advanced3DVisualsWrapper
            canvasRef={useRef<HTMLCanvasElement>(null)}
            scrollY={0}
            audioEnergy={mouthEnergyRef.current}
            mathFormulas={visibleHistory?.flatMap((h: any) => h.ops?.filter((o: any) => o.op === "latex").map((o: any) => o.latex)) || []}
            intensity="high"
          />
        </div>

        {/* RIGHT 3D PANEL - Physics primitives & volumetric lighting */}
        <div
          style={{
            position: "absolute",
            right: 0,
            top: 0,
            bottom: 0,
            width: "20%",
            maxWidth: 300,
            minWidth: 200,
            zIndex: 1,
            pointerEvents: "none",
            opacity: 0.8,
          }}
        >
          <canvas
            ref={useRef<HTMLCanvasElement>(null)}
            style={{ width: "100%", height: "100%", display: "block" }}
          />
          <Advanced3DVisualsWrapper
            canvasRef={useRef<HTMLCanvasElement>(null)}
            scrollY={0}
            audioEnergy={mouthEnergyRef.current}
            mathFormulas={visibleHistory?.flatMap((h: any) => h.ops?.filter((o: any) => o.op === "latex").map((o: any) => o.latex)) || []}
            intensity="high"
          />
        </div>

        {/* CENTER CONTENT AREA */}
        <div
          style={{
            position: "absolute",
            left: "20%",
            right: "20%",
            top: 0,
            bottom: 0,
            zIndex: 10,
            pointerEvents: "auto",
            display: "flex",
            flexDirection: "column",
          }}
        >
          {renderMode === "board_step" ? (
            // BoardStepRenderer: AI-generated step-by-step with proper LaTeX rendering
            <div style={{ flex: 1, background: "transparent", padding: 20, position: "relative" }}>
              {/* Full-screen 3D background layer */}
              <canvas
                ref={crazy3DCanvasRef}
                style={{
                  position: "absolute",
                  inset: 0,
                  width: "100%",
                  height: "100%",
                  zIndex: 0,
                  pointerEvents: "none",
                }}
              />
              {/* Crazy3DChaos 3D Scene - Center */}
              <Crazy3DChaos
                canvasRef={crazy3DCanvasRef}
                scrollY={0}
                audioEnergy={mouthEnergyRef.current}
                mathFormulas={visibleHistory?.flatMap((h: any) => h.ops?.filter((o: any) => o.op === "latex").map((o: any) => o.latex)) || []}
              />
              {/* Floating 3D Visual Cards surrounding the board */}
              <Floating3DVisualCards
                formulas={visibleHistory?.flatMap((h: any) => h.ops?.filter((o: any) => o.op === "latex").map((o: any) => o.latex)) || []}
              />
              {/* Advanced 3D Visuals overlay in center */}
              <div style={{ position: "relative", zIndex: 5, flex: 1 }}>
                <BoardStepRenderer
                  beat={boardStepController.currentBeat}
                  history={visibleHistory}
                  autoPlay={autoPlay}
                  speed={playbackSpeed}
                  isLoading={boardStepController.isLoading}
                  isPaused={boardStepController.isPaused}
                  userWaitingForClick={boardStepController.userWaitingForClick}
                  currentProgress={boardStepController.totalProgress}
                  onAdvance={boardStepController.advanceToNextBeat}
                  onPauseToggle={boardStepController.setIsPaused}
                />
              </div>
            </div>
          ) : (
            // Excalidraw Canvas: for student interaction & free-form drawing
            <div style={{ flex: 1, position: "relative", background: "transparent" }}>
              {/* Full-screen 3D background for Excalidraw mode too */}
              <canvas
                ref={useRef<HTMLCanvasElement>(null)}
                style={{
                  position: "absolute",
                  inset: 0,
                  width: "100%",
                  height: "100%",
                  zIndex: 0,
                  pointerEvents: "none",
                }}
              />
              <Advanced3DVisualsWrapper
                canvasRef={useRef<HTMLCanvasElement>(null)}
                scrollY={0}
                audioEnergy={mouthEnergyRef.current}
                mathFormulas={visibleHistory?.flatMap((h: any) => h.ops?.filter((o: any) => o.op === "latex").map((o: any) => o.latex)) || []}
                intensity="medium"
              />
              <React.Suspense
                fallback={
                  <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: "#00d4b8", zIndex: 10, position: "relative" }}>
                    Initializing chalkboard canvas…
                  </div>
                }
              >
                <div style={{ zIndex: 10, position: "relative", background: "transparent", width: "100%", height: "100%" }}>
                  <ExcalidrawLib
                    excalidrawAPI={setExcalidrawAPI}
                    onChange={onChange}
                    initialData={{
                      elements: [],
                      appState: {
                        theme: "dark",
                        viewBackgroundColor: "transparent",
                        gridSize: 20,
                        zoom: { value: 1 as any },
                      },
                      files: {},
                    }}
                    UIOptions={{
                      canvasActions: {
                        export: false,
                        loadScene: false,
                        clearCanvas: false,
                        saveToActiveFile: false,
                        toggleTheme: false,
                        saveAsImage: false,
                        changeViewBackgroundColor: false,
                      },
                      welcomeScreen: false,
                    }}
                  />
                </div>
              </React.Suspense>
            </div>
          )}
        </div>
      </div>

      {/* 3D Avatar Persona Educator Floating PiP Widget (Excalidraw mode only; board_step uses side HUD) */}
      {lectureState.active && renderMode === "excalidraw" && (
        <div
          style={{
            position: "absolute",
            bottom: 20,
            right: 20,
            width: 240,
            height: 320,
            background: "rgba(0,0,0,0.85)",
            border: "2px solid #00d4b8",
            borderRadius: "16px",
            overflow: "hidden",
            boxShadow: "0 8px 32px rgba(0, 212, 184, 0.3)",
            zIndex: 25,
            pointerEvents: "auto",
            backdropFilter: "blur(12px)",
          }}
        >
          <ThreeHumanHost
            mouthEnergyRef={mouthEnergyRef}
            isSpeaking={isAiSpeaking}
            isListening={false}
            seed={personaSlug || "default_educator"}
          />
        </div>
      )}

      {/* Start Live Session Quick Trigger Pill on Chalkboard */}
      {/* Hidden for uploaded material: the step board is already running there. */}
      {!lectureState.active && connected && !showStartModal && !activePackId && (
        <div
          style={{
            position: "absolute",
            bottom: 20,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 20,
            pointerEvents: "auto",
          }}
        >
          <button
            onClick={() => setShowStartModal(true)}
            style={{
              background: "linear-gradient(135deg, #00d4b8 0%, #00a892 100%)",
              color: "#07080b",
              border: "none",
              padding: "10px 22px",
              borderRadius: "999px",
              fontWeight: 700,
              fontSize: 13,
              cursor: "pointer",
              boxShadow: "0 8px 24px rgba(0, 212, 184, 0.4)",
              display: "flex",
              alignItems: "center",
              gap: 8,
              transition: "transform 0.15s ease",
            }}
            onMouseDown={(e) => (e.currentTarget.style.transform = "scale(0.97)")}
            onMouseUp={(e) => (e.currentTarget.style.transform = "scale(1)")}
          >
            <span>▶</span> Start Live Board Session
          </button>
        </div>
      )}

      {/* Lecture Modal Form (when explicitly opened) */}
      {!lectureState.active && connected && showStartModal && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "rgba(0, 0, 0, 0.55)",
            backdropFilter: "blur(6px)",
            zIndex: 30,
            pointerEvents: "auto",
          }}
        >
          <div
            style={{
              background: "rgba(20, 22, 34, 0.98)",
              border: "1px solid #2d2d44",
              borderRadius: "18px",
              padding: "26px 32px",
              boxShadow: "0 24px 64px rgba(0,0,0,0.8)",
              maxWidth: 460,
              width: "90%",
              textAlign: "center",
              position: "relative",
            }}
          >
            <button
              onClick={() => setShowStartModal(false)}
              style={{
                position: "absolute",
                top: 14,
                right: 16,
                background: "transparent",
                border: "none",
                color: "#888",
                fontSize: 18,
                cursor: "pointer",
                padding: 4,
              }}
            >
              ✕
            </button>
            <h3 style={{ color: "#fff", margin: "0 0 8px 0", fontSize: 18, fontWeight: 600 }}>
              Start a Live Whiteboard Session
            </h3>
            <p style={{ color: "#aaa", margin: "0 0 20px 0", fontSize: 13, lineHeight: 1.5 }}>
              AI will explain any topic directly on this canvas with real-time strokes, diagrams, and speech
            </p>
            <LectureStartForm
              onStart={(topic, persona, mode) => {
                setShowStartModal(false);
                api.startCourse(topic, persona, mode);
              }}
            />
          </div>
        </div>
      )}

      {/* Active Lecture Controls (Excalidraw mode only; board_step renders controls cleanly in header & HUD) */}
      {lectureState.active && renderMode === "excalidraw" && (
        <div
          style={{
            position: "absolute",
            bottom: 16,
            left: "50%",
            transform: "translateX(-50%)",
            display: "flex",
            gap: 8,
            zIndex: 20,
            pointerEvents: "auto",
          }}
        >
          <button
            onClick={() => api.interrupt()}
            title="Interrupt / Ask a question"
            style={{
              background: "linear-gradient(135deg, #ff4757 0%, #ff2e43 100%)",
              border: "none",
              color: "#fff",
              padding: "10px 16px",
              borderRadius: "10px",
              cursor: "pointer",
              fontSize: 13,
              fontWeight: 600,
              display: "flex",
              alignItems: "center",
              gap: 6,
              boxShadow: "0 4px 16px rgba(255, 71, 87, 0.4)",
              transition: "transform 0.15s, box-shadow 0.15s",
            }}
            onMouseDown={(e) => (e.currentTarget.style.transform = "scale(0.97)")}
            onMouseUp={(e) => (e.currentTarget.style.transform = "scale(1)")}
            onMouseLeave={(e) => (e.currentTarget.style.transform = "scale(1)")}
          >
            <span style={{ fontSize: 14 }}>✋</span>
            Interrupt
          </button>

          <button
            onClick={() => api.nextBeat()}
            title="Next beat"
            disabled={processingStrokesRef.current}
            style={{
              background: "linear-gradient(135deg, #ffb700 0%, #ff9f00 100%)",
              border: "none",
              color: "#1a1a2e",
              padding: "10px 16px",
              borderRadius: "10px",
              cursor: processingStrokesRef.current ? "not-allowed" : "pointer",
              fontSize: 13,
              fontWeight: 600,
              display: "flex",
              alignItems: "center",
              gap: 6,
              opacity: processingStrokesRef.current ? 0.6 : 1,
              boxShadow: "0 4px 16px rgba(255, 183, 0, 0.4)",
            }}
          >
            <span style={{ fontSize: 14 }}>▶</span>
            Next
          </button>

          <button
            onClick={() => api.setMode("socratic_practice")}
            title="Switch to Socratic Practice"
            style={{
              background: "rgba(167,139,250,0.2)",
              border: "1px solid #a78bfa",
              color: "#a78bfa",
              padding: "10px 14px",
              borderRadius: "10px",
              cursor: "pointer",
              fontSize: 12,
              fontWeight: 500,
            }}
          >
            Socratize
          </button>
        </div>
      )}

      <style jsx>{`
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.5; }
        }
      `}</style>
    </div>
  );
};

// Excalidraw import (lazy loaded)
const ExcalidrawLib = React.lazy(() =>
  import("@excalidraw/excalidraw").then((mod) => ({
    default: mod.Excalidraw,
  }))
);

// Lecture Start Form Component
interface LectureStartFormProps {
  onStart: (topic: string, persona: string, mode: string) => void;
}

const LectureStartForm: React.FC<LectureStartFormProps> = ({ onStart }) => {
  const [topic, setTopic] = useState("");
  const [persona, setPersona] = useState("socratic_mentor");
  const [mode, setMode] = useState("lecture_board");
  const [loading, setLoading] = useState(false);

  const personas = [
    { value: "socratic_mentor", label: "Socratic Mentor", desc: "Questions-first, guides discovery" },
    { value: "intuition_storyteller", label: "Intuition Storyteller", desc: "Visual analogies, real-world narratives" },
    { value: "rigorous_professor", label: "Rigorous Professor", desc: "Precise definitions, formal proofs" },
    { value: "feynman_explainer", label: "Feynman Explainer", desc: "Simple language, mental models" },
  ];

  const modes = [
    { value: "lecture_board", label: "Lecture Board", desc: "Full board teaching with live strokes" },
    { value: "interactive_sim", label: "Interactive Sim", desc: "Runnable simulations embedded in board" },
    { value: "flip_teach_back", label: "Flip Teach-Back", desc: "Student teaches, AI evaluates" },
    { value: "socratic_practice", label: "Socratic Practice", desc: "Guided problem-solving ladder" },
  ];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim() || loading) return;
    setLoading(true);
    onStart(topic.trim(), persona, mode);
    setLoading(false);
  };

  return (
    <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ textAlign: "left" }}>
        <label
          style={{ display: "block", color: "#aaa", fontSize: 11, marginBottom: 6, textTransform: "uppercase" }}
        >
          Topic to Learn
        </label>
        <input
          type="text"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder="e.g., Calculus: Chain Rule, Neural Networks, Orbital Mechanics"
          style={{
            width: "100%",
            background: "#16162e",
            border: "1px solid #2d2d44",
            borderRadius: "10px",
            padding: "12px 16px",
            color: "#fff",
            fontSize: 15,
            outline: "none",
            transition: "border-color 0.2s",
          }}
          onFocus={(e) => (e.currentTarget.style.borderColor = "#ffb700")}
          onBlur={(e) => (e.currentTarget.style.borderColor = "#2d2d44")}
          required
          autoFocus
        />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <div style={{ textAlign: "left" }}>
          <label
            style={{ display: "block", color: "#aaa", fontSize: 11, marginBottom: 6, textTransform: "uppercase" }}
          >
            Educator Persona
          </label>
          <select
            value={persona}
            onChange={(e) => setPersona(e.target.value)}
            style={{
              width: "100%",
              background: "#16162e",
              border: "1px solid #2d2d44",
              borderRadius: "10px",
              padding: "10px 12px",
              color: "#fff",
              fontSize: 13,
              outline: "none",
              cursor: "pointer",
            }}
          >
            {personas.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        <div style={{ textAlign: "left" }}>
          <label
            style={{ display: "block", color: "#aaa", fontSize: 11, marginBottom: 6, textTransform: "uppercase" }}
          >
            Teaching Mode
          </label>
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value)}
            style={{
              width: "100%",
              background: "#16162e",
              border: "1px solid #2d2d44",
              borderRadius: "10px",
              padding: "10px 12px",
              color: "#fff",
              fontSize: 13,
              outline: "none",
              cursor: "pointer",
            }}
          >
            {modes.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <button
        type="submit"
        disabled={!topic.trim() || loading}
        style={{
          background: "linear-gradient(135deg, #00d4b8 0%, #00b89c 100%)",
          border: "none",
          color: "#1a1a2e",
          padding: "14px 24px",
          borderRadius: "10px",
          cursor: topic.trim() && !loading ? "pointer" : "not-allowed",
          fontSize: 14,
          fontWeight: 700,
          textTransform: "uppercase",
          letterSpacing: "0.5px",
          opacity: topic.trim() && !loading ? 1 : 0.5,
          transition: "opacity 0.2s, transform 0.1s",
          marginTop: 4,
        }}
        onMouseDown={(e) => !loading && (e.currentTarget.style.transform = "scale(0.98)")}
        onMouseUp={(e) => !loading && (e.currentTarget.style.transform = "scale(1)")}
        onMouseLeave={(e) => !loading && (e.currentTarget.style.transform = "scale(1)")}
      >
        {loading ? "Starting..." : "Begin Live Lecture"}
      </button>
    </form>
  );
};

export default LiveTeacherBoard;