"use client";

import React, { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Code2,
  FileText,
  Layers,
  Play,
  Sparkles,
  X,
} from "lucide-react";
import type { ArchitectureNode, VisualDirective } from "@/lib/api";

interface DynamicVisualStageProps {
  directive: VisualDirective;
  codeValue: string;
  onCodeChange: (nextCode: string) => void;
  codeStdout: string;
  onRunCode: () => void;
  isRunningCode?: boolean;
  onDiscussVisual?: (contextText: string) => void;
  onClose?: () => void;
}

/**
 * Magic-Canvas-style dynamic visual surface driven strictly by live AI directives.
 * Renders nothing when directive.mode === "none" so 1-on-1 calls stay pure video.
 */
export function DynamicVisualStage({
  directive,
  codeValue,
  onCodeChange,
  codeStdout,
  onRunCode,
  isRunningCode = false,
  onDiscussVisual,
  onClose,
}: DynamicVisualStageProps) {
  const [selectedNodeId, setSelectedNodeId] = useState<string>("");

  const layeredColumns = useMemo(() => {
    const arch = directive.architecture;
    if (!arch || !arch.nodes.length) return [] as ArchitectureNode[][];

    const nodeMap = new Map(arch.nodes.map((n) => [n.id, n]));
    const inDeg = new Map<string, number>(arch.nodes.map((n) => [n.id, 0]));
    const adj = new Map<string, string[]>(arch.nodes.map((n) => [n.id, []]));

    arch.edges.forEach((e) => {
      if (nodeMap.has(e.source) && nodeMap.has(e.target)) {
        adj.get(e.source)!.push(e.target);
        inDeg.set(e.target, (inDeg.get(e.target) || 0) + 1);
      }
    });

    const depth = new Map<string, number>();
    const queue: string[] = [];
    arch.nodes.forEach((n) => {
      if ((inDeg.get(n.id) || 0) === 0) {
        depth.set(n.id, 0);
        queue.push(n.id);
      }
    });
    if (!queue.length) {
      depth.set(arch.nodes[0].id, 0);
      queue.push(arch.nodes[0].id);
    }

    while (queue.length) {
      const cur = queue.shift()!;
      const curDepth = depth.get(cur) || 0;
      for (const nxt of adj.get(cur) || []) {
        const nextDepth = Math.min(4, curDepth + 1);
        if (!depth.has(nxt) || nextDepth > (depth.get(nxt) || 0)) {
          depth.set(nxt, nextDepth);
          queue.push(nxt);
        }
      }
    }

    const cols = new Map<number, ArchitectureNode[]>();
    arch.nodes.forEach((n, idx) => {
      const d = depth.get(n.id) ?? idx % 3;
      if (!cols.has(d)) cols.set(d, []);
      cols.get(d)!.push(n);
    });

    return Array.from(cols.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, group]) => group);
  }, [directive.architecture]);

  if (!directive || directive.mode === "none") {
    return null;
  }

  const selectedNode = directive.architecture?.nodes.find((n) => n.id === selectedNodeId) || null;

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        width: "100%",
        background: "#08090f",
        borderRadius: "16px",
        border: "1px solid var(--border)",
        overflow: "hidden",
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "10px 16px",
          borderBottom: "1px solid var(--border)",
          background: "rgba(13, 16, 25, 0.96)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0 }}>
          {directive.mode === "coding" ? (
            <Code2 size={15} color="#00d4b8" />
          ) : directive.mode === "architecture" ? (
            <Layers size={15} color="#ffb700" />
          ) : (
            <FileText size={15} color="#00d4b8" />
          )}
          <span
            style={{
              fontSize: "0.86rem",
              fontWeight: 600,
              color: "#f8fafc",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {directive.title || "Interactive Workspace"}
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <span className="badge badge-teal" style={{ fontSize: "0.7rem" }}>
            {directive.mode.replace("_", " ").toUpperCase()}
          </span>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="btn"
              style={{ padding: "4px 7px", borderRadius: "8px" }}
              title="Hide Visual Workspace"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Mode 1: Dynamic AI Architecture Graph */}
      {directive.mode === "architecture" && directive.architecture && (
        <div style={{ flex: 1, overflowY: "auto", padding: "16px", display: "flex", flexDirection: "column", gap: "14px" }}>
          {directive.architecture.probe_question && (
            <div
              style={{
                padding: "10px 14px",
                borderRadius: "10px",
                background: "rgba(255, 183, 0, 0.07)",
                border: "1px solid rgba(255, 183, 0, 0.25)",
                fontSize: "0.82rem",
                color: "#fde68a",
                lineHeight: 1.45,
              }}
            >
              <strong>Focus Probe:</strong> {directive.architecture.probe_question}
            </div>
          )}

          {/* Topological Columns */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: `repeat(${Math.max(1, layeredColumns.length)}, minmax(150px, 1fr))`,
              gap: "14px",
              alignItems: "start",
            }}
          >
            {layeredColumns.map((col, colIdx) => (
              <div key={colIdx} style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                {col.map((node) => {
                  const isHighlighted = directive.architecture?.highlight_ids?.includes(node.id);
                  const isSelected = selectedNodeId === node.id;
                  const statusColor =
                    node.status === "bottleneck" ? "#ef4444" : node.status === "warning" ? "#f59e0b" : "#00d4b8";
                  return (
                    <button
                      key={node.id}
                      type="button"
                      onClick={() => setSelectedNodeId(isSelected ? "" : node.id)}
                      style={{
                        textAlign: "left",
                        padding: "11px 12px",
                        borderRadius: "12px",
                        background: isSelected
                          ? "rgba(0, 212, 184, 0.1)"
                          : isHighlighted
                          ? "rgba(255, 183, 0, 0.08)"
                          : "rgba(255, 255, 255, 0.03)",
                        border: `1.5px solid ${
                          isSelected ? "#00d4b8" : isHighlighted ? "#ffb700" : "rgba(255, 255, 255, 0.08)"
                        }`,
                        color: "var(--fg)",
                        cursor: "pointer",
                        display: "flex",
                        flexDirection: "column",
                        gap: "5px",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "6px" }}>
                        <span style={{ fontSize: "0.83rem", fontWeight: 600 }}>{node.label}</span>
                        <span
                          style={{
                            width: "8px",
                            height: "8px",
                            borderRadius: "50%",
                            background: statusColor,
                            boxShadow: `0 0 8px ${statusColor}`,
                            flexShrink: 0,
                          }}
                        />
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.7rem", color: "var(--fg-dim)" }}>
                        <span>{node.role}</span>
                        <span>~{node.latency_ms}ms</span>
                      </div>
                      {node.note && (
                        <div style={{ fontSize: "0.73rem", color: "var(--fg-muted)", lineHeight: 1.35 }}>{node.note}</div>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>

          {/* Active Data Flow Edges */}
          {directive.architecture.edges.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", paddingTop: "4px" }}>
              {directive.architecture.edges.map((edge, idx) => (
                <span
                  key={idx}
                  style={{
                    padding: "4px 9px",
                    borderRadius: "999px",
                    background: "rgba(255,255,255,0.03)",
                    border: "1px solid var(--border)",
                    fontSize: "0.72rem",
                    color: edge.active ? "#00d4b8" : "var(--fg-dim)",
                  }}
                >
                  {edge.source} → {edge.target}
                  {edge.label ? ` (${edge.label})` : ""}
                </span>
              ))}
            </div>
          )}

          {selectedNode && onDiscussVisual && (
            <div
              style={{
                marginTop: "auto",
                padding: "10px 14px",
                borderRadius: "10px",
                background: "rgba(0, 212, 184, 0.07)",
                border: "1px solid rgba(0, 212, 184, 0.25)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "10px",
              }}
            >
              <div style={{ fontSize: "0.8rem", color: "#e2e8f0" }}>
                <strong>{selectedNode.label}:</strong> {selectedNode.note || `${selectedNode.role} (${selectedNode.status})`}
              </div>
              <button
                type="button"
                onClick={() =>
                  onDiscussVisual(`Looking at ${selectedNode.label} (${selectedNode.status}), I would handle scaling and resilience by `)
                }
                className="btn btn-primary"
                style={{ padding: "5px 12px", fontSize: "0.76rem", borderRadius: "999px", flexShrink: 0 }}
              >
                <Sparkles size={12} /> Reference in Turn
              </button>
            </div>
          )}
        </div>
      )}

      {/* Mode 2: Dynamic Coding Challenge + Jailed Python Sandbox */}
      {directive.mode === "coding" && directive.coding && (
        <div style={{ flex: 1, overflowY: "auto", padding: "14px", display: "flex", flexDirection: "column", gap: "10px" }}>
          <div style={{ fontSize: "0.82rem", color: "#e2e8f0", lineHeight: 1.5 }}>
            {directive.coding.prompt}
          </div>

          {directive.coding.test_cases.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
              {directive.coding.test_cases.map((tc, i) => (
                <div
                  key={i}
                  style={{
                    padding: "6px 10px",
                    borderRadius: "8px",
                    background: "rgba(255,255,255,0.03)",
                    border: "1px solid var(--border)",
                    fontFamily: "var(--font-mono)",
                    fontSize: "0.72rem",
                    color: "#94a3b8",
                  }}
                >
                  <span style={{ color: "#00d4b8" }}>in:</span> {tc.input} →{" "}
                  <span style={{ color: "#ffb700" }}>out:</span> {tc.expected}
                </div>
              ))}
            </div>
          )}

          <textarea
            value={codeValue}
            onChange={(e) => onCodeChange(e.target.value)}
            spellCheck={false}
            style={{
              flex: 1,
              minHeight: "200px",
              width: "100%",
              background: "#040508",
              color: "#f8fafc",
              border: "1px solid var(--border)",
              borderRadius: "10px",
              padding: "12px",
              fontFamily: "var(--font-mono)",
              fontSize: "0.82rem",
              lineHeight: 1.5,
              resize: "vertical",
              outline: "none",
            }}
          />

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px" }}>
            <button
              type="button"
              onClick={onRunCode}
              disabled={isRunningCode}
              className="btn btn-primary"
              style={{ padding: "7px 14px", fontSize: "0.8rem", borderRadius: "999px" }}
            >
              <Play size={13} /> {isRunningCode ? "Running…" : "Run in Python Sandbox"}
            </button>
            {directive.coding.data_structure_hint && (
              <span style={{ fontSize: "0.74rem", color: "var(--fg-dim)" }}>{directive.coding.data_structure_hint}</span>
            )}
          </div>

          {codeStdout && (
            <pre
              style={{
                padding: "10px 12px",
                borderRadius: "8px",
                background: "#030407",
                border: "1px solid var(--border)",
                fontFamily: "var(--font-mono)",
                fontSize: "0.76rem",
                color: codeStdout.startsWith("Error") ? "#fca5a5" : "#00d4b8",
                maxHeight: "120px",
                overflowY: "auto",
              }}
            >
              {codeStdout}
            </pre>
          )}
        </div>
      )}

      {/* Mode 3: Interactive Scenario / Schema / Log Card */}
      {directive.mode === "scenario_card" && directive.scenario_card && (
        <div style={{ flex: 1, overflowY: "auto", padding: "16px", display: "flex", flexDirection: "column", gap: "12px" }}>
          <p style={{ fontSize: "0.84rem", color: "var(--fg-muted)", lineHeight: 1.55 }}>
            {directive.scenario_card.summary}
          </p>

          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {directive.scenario_card.items.map((item, idx) => (
              <div
                key={idx}
                onClick={() => onDiscussVisual?.(`Regarding ${item.label} (${item.value}): `)}
                style={{
                  padding: "10px 12px",
                  borderRadius: "10px",
                  background: "rgba(255,255,255,0.03)",
                  border: "1px solid var(--border)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "12px",
                  cursor: onDiscussVisual ? "pointer" : "default",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  {item.status === "warning" ? (
                    <AlertTriangle size={14} color="#f59e0b" />
                  ) : item.status === "ok" ? (
                    <CheckCircle2 size={14} color="#00d4b8" />
                  ) : (
                    <Activity size={14} color="#94a3b8" />
                  )}
                  <strong style={{ fontSize: "0.82rem" }}>{item.label}</strong>
                </div>
                <span style={{ fontSize: "0.8rem", color: "var(--fg-muted)", fontFamily: "var(--font-mono)" }}>
                  {item.value}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
