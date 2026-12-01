"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import katex from "katex";
import "katex/dist/katex.min.css";
import "@excalidraw/excalidraw/index.css";
import { Bookmark, Eraser, History, HelpCircle } from "lucide-react";

const Excalidraw = dynamic(
  async () => (await import("@excalidraw/excalidraw")).Excalidraw,
  { ssr: false }
);

type ExcalidrawElement = Record<string, unknown>;
type ExcalidrawApiHandle = {
  updateScene: (scene: { elements?: readonly ExcalidrawElement[] }) => void;
  getSceneElements: () => readonly ExcalidrawElement[];
  getAppState: () => { selectedElementIds?: Record<string, boolean> };
  scrollToContent: (target?: readonly ExcalidrawElement[], opts?: { fitToContent?: boolean }) => void;
};

export interface BoardCheckpoint {
  id: string;
  label: string;
  elements: ExcalidrawElement[];
}

export interface EduWhiteboardProps {
  sessionId?: string;
  apiBaseUrl?: string;
  pinnedLatex?: string;
  height?: string;
  externalMermaid?: { id: number; diagram: string } | null;
  onInterruptSelection?: (payload: { selectedIds: string[]; question: string }) => void;
}

export function EduWhiteboard({
  sessionId = "session-demo-1",
  apiBaseUrl,
  pinnedLatex = "",
  height = "560px",
  externalMermaid,
  onInterruptSelection,
}: EduWhiteboardProps) {
  const pendingMermaidRef = useRef<string | null>(null);
  const resolveApiBase = useCallback(
    () =>
      apiBaseUrl ||
      process.env.NEXT_PUBLIC_API_URL ||
      (typeof window !== "undefined"
        ? `${window.location.protocol}//${window.location.hostname}:8000`
        : "http://localhost:8000"),
    [apiBaseUrl]
  );
  const apiRef = useRef<ExcalidrawApiHandle | null>(null);
  const [checkpoints, setCheckpoints] = useState<BoardCheckpoint[]>([]);
  const [erasedCount, setErasedCount] = useState(0);
  const [question, setQuestion] = useState("");
  const [statusMsg, setStatusMsg] = useState("Excalidraw MIT Chalkboard active");

  const syncToBackend = useCallback(
    async (elements: readonly ExcalidrawElement[]) => {
      try {
        await fetch(`${resolveApiBase()}/api/v1/board/${sessionId}/elements`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ elements }),
        });
      } catch {
        // Keep canvas interactive even if backend is offline
      }
    },
    [resolveApiBase, sessionId]
  );

  const saveCheckpoint = async (label: string) => {
    const api = apiRef.current;
    if (!api) return;
    const snapshot = structuredClone([...api.getSceneElements()]);
    const id = `ckpt_${checkpoints.length + 1}`;
    setCheckpoints((prev) => [...prev, { id, label, elements: snapshot }]);
    await syncToBackend(snapshot);
    setStatusMsg(`Checkpoint saved: "${label}"`);
  };

  const drawMermaidDiagram = useCallback(
    async (mermaidDef: string, tag = "lesson_diagram") => {
      const api = apiRef.current;
      if (!api) return;
      try {
        const [{ parseMermaidToExcalidraw }, { convertToExcalidrawElements }] = await Promise.all([
          import("@excalidraw/mermaid-to-excalidraw"),
          import("@excalidraw/excalidraw"),
        ]);
        const { elements: skeleton } = await parseMermaidToExcalidraw(mermaidDef);
        const created = convertToExcalidrawElements(skeleton).map((el) => ({
          ...el,
          customData: { tag },
        }));
        const next = [...api.getSceneElements(), ...created];
        api.updateScene({ elements: next });
        api.scrollToContent(created, { fitToContent: true });
        await syncToBackend(next);
        setStatusMsg(`Injected ${tag} onto canvas`);
      } catch {
        setStatusMsg("Failed to parse diagram syntax.");
      }
    },
    [syncToBackend]
  );

  useEffect(() => {
    if (!externalMermaid?.diagram) return;
    if (apiRef.current) {
      drawMermaidDiagram(externalMermaid.diagram, "personalized_diagram");
    } else {
      pendingMermaidRef.current = externalMermaid.diagram;
    }
  }, [externalMermaid, drawMermaidDiagram]);

  const rubSelectedOrTag = async (tag?: string) => {
    const api = apiRef.current;
    if (!api) return;
    const selectedMap = api.getAppState().selectedElementIds ?? {};
    const current = [...api.getSceneElements()];
    const remaining = current.filter((el) => {
      const id = String(el.id ?? "");
      const elTag = (el.customData as { tag?: string } | undefined)?.tag;
      if (tag) return elTag !== tag;
      return !selectedMap[id];
    });
    const removed = current.length - remaining.length;
    api.updateScene({ elements: remaining });
    setErasedCount((c) => c + removed);
    await syncToBackend(remaining);
    setStatusMsg(`Rubbed ${removed} element(s) into Undo Drawer`);
  };

  const rewindToCheckpoint = async (ckptId: string) => {
    const api = apiRef.current;
    const target = checkpoints.find((c) => c.id === ckptId);
    if (!api || !target) return;
    api.updateScene({ elements: structuredClone(target.elements) });
    await syncToBackend(target.elements);
    setStatusMsg(`Rewound chalkboard to "${target.label}"`);
  };

  const handleCircleToAskInterrupt = async () => {
    const api = apiRef.current;
    if (!api || !question.trim()) return;
    const selectedIds = Object.keys(api.getAppState().selectedElementIds ?? {});
    onInterruptSelection?.({ selectedIds, question: question.trim() });
    try {
      await fetch(`${resolveApiBase()}/api/v1/board/${sessionId}/interrupt`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: question.trim(),
          selected_element_ids: selectedIds,
          preferred_recovery: selectedIds.length > 0 ? "rub_and_rewrite" : "auto",
        }),
      });
    } catch {
      // Offline safe
    }
    if (selectedIds.length > 0) {
      await rubSelectedOrTag();
    }
    setQuestion("");
    setStatusMsg("Circle-to-Ask submitted: Teacher cleared area for re-explanation.");
  };

  const renderedFormulaHtml = pinnedLatex ? katex.renderToString(pinnedLatex, { throwOnError: false }) : "";

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: height,
        background: "rgba(18, 18, 22, 0.96)",
        borderRadius: "12px",
        border: "1px solid var(--border)",
        overflow: "hidden",
        boxShadow: "0 20px 40px rgba(0,0,0,0.45)",
      }}
    >
      {/* Clean Whiteboard Toolbar */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "10px",
          padding: "10px 14px",
          background: "rgba(10, 11, 14, 0.9)",
          borderBottom: "1px solid var(--border)",
        }}
      >
        {/* Pinned Formula (shown only when lesson has formula) */}
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          {renderedFormulaHtml ? (
            <>
              <span className="badge badge-amber">
                <Bookmark size={11} /> PINNED
              </span>
              <span
                dangerouslySetInnerHTML={{ __html: renderedFormulaHtml }}
                style={{ fontSize: "0.9rem", color: "#f8fafc" }}
              />
            </>
          ) : (
            <span style={{ fontSize: "0.82rem", color: "var(--fg-muted)", fontWeight: 500 }}>
              Interactive Whiteboard
            </span>
          )}
        </div>

        {/* Clean Action Buttons */}
        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" }}>
          <button
            onClick={() => saveCheckpoint(`Checkpoint ${checkpoints.length + 1}`)}
            className="btn"
            style={{ padding: "5px 10px", fontSize: "0.75rem" }}
          >
            <Bookmark size={12} /> Save Snapshot
          </button>

          <button
            onClick={() => rubSelectedOrTag()}
            className="btn"
            style={{ padding: "5px 10px", fontSize: "0.75rem", color: "#f87171" }}
          >
            <Eraser size={12} /> Erase Selected
          </button>

          {checkpoints.map((c) => (
            <button
              key={c.id}
              onClick={() => rewindToCheckpoint(c.id)}
              className="btn"
              style={{ padding: "5px 9px", fontSize: "0.73rem", color: "var(--accent-bright)" }}
            >
              <History size={11} /> {c.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Excalidraw Canvas */}
      <div style={{ flex: 1, position: "relative", minHeight: "360px" }}>
        <Excalidraw
          theme="dark"
          excalidrawAPI={(api) => {
            const handle = api as unknown as ExcalidrawApiHandle;
            apiRef.current = handle;
            if (pendingMermaidRef.current) {
              const diagram = pendingMermaidRef.current;
              pendingMermaidRef.current = null;
              setTimeout(() => {
                drawMermaidDiagram(diagram, "personalized_diagram");
              }, 60);
            }
          }}
        />
      </div>

      {/* Clean Circle-To-Ask Bar */}
      <div
        style={{
          display: "flex",
          gap: "8px",
          alignItems: "center",
          padding: "10px 14px",
          background: "rgba(10, 11, 14, 0.95)",
          borderTop: "1px solid var(--border)",
        }}
      >
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Select or circle anything on the board, then ask about it..."
          style={{
            flex: 1,
            padding: "8px 12px",
            borderRadius: "7px",
            background: "#12141a",
            border: "1px solid var(--border-strong)",
            color: "#fafafa",
            fontSize: "0.84rem",
            fontFamily: "var(--font-sans)",
          }}
        />

        <button
          onClick={handleCircleToAskInterrupt}
          className="btn btn-primary"
          style={{ padding: "8px 14px", fontSize: "0.82rem", whiteSpace: "nowrap" }}
        >
          <HelpCircle size={14} /> Ask About Selection
        </button>
      </div>
    </div>
  );
}
