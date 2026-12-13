"use client";

import React, { useState } from "react";
import { Upload, AlertCircle, Loader } from "lucide-react";
import { LiveTeacherBoard } from "@/components/board/LiveTeacherBoard";
import { getApiBaseUrl } from "@/lib/api";
import type { LineAnnotation } from "@/lib/api";
import { PdfAct, pdfActsToLines, toControllerActs } from "@/lib/pdfActsToLines";
import type { Act } from "@/hooks/useBoardStepController";

export default function BoardFromMaterialPage() {
  const [packId, setPackId] = useState<string>("");
  const [lines, setLines] = useState<LineAnnotation[]>([]);
  const [acts, setActs] = useState<Act[]>([]);
  const [pageCount, setPageCount] = useState<number>(0);
  const [fileName, setFileName] = useState<string>("");
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");

  const handlePdfUpload = async (file: File) => {
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setUploadError("Only PDF files are supported");
      return;
    }

    setIsUploading(true);
    setUploadError("");

    try {
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch(`${getApiBaseUrl()}/api/v1/knowledge/materials/compile-pdf`, {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.detail || "Failed to upload PDF");
      }

      const result = (await response.json()) as { pack_id: string; file: string; acts: PdfAct[] };
      setPackId(result.pack_id);
      setFileName(result.file);
      setLines(pdfActsToLines(result.acts ?? []));
      setActs(toControllerActs(result.acts ?? [], result.file) as unknown as Act[]);
      setPageCount(result.acts?.length ?? 0);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setIsUploading(false);
    }
  };

  if (packId && fileName) {
    return (
      <LiveTeacherBoard
        sessionId={`board-${packId}`}
        lesson={{
          lessonId: packId,
          title: fileName,
          concept: "Uploaded Material",
          subtitle: `${pageCount} page${pageCount === 1 ? "" : "s"}`,
          overview: `Learning from: ${fileName}`,
          lines,
        }}
        personaSlug="tutor"
        personaName="AI Tutor"
        personaVoice="default"
        activePackId={packId}
        initialActs={acts}
        pinnedLatex=""
        externalMermaid={null}
      />
    );
  }

  return (
    <div className="container" style={{ maxWidth: "560px", paddingTop: "4rem", paddingBottom: "4rem" }}>
      <div className="card" style={{ padding: "2rem", textAlign: "center" }}>
        <div
          style={{
            width: "48px",
            height: "48px",
            margin: "0 auto 1.25rem",
            borderRadius: "12px",
            background: "var(--teal-soft)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "var(--teal)",
          }}
        >
          <Upload size={24} />
        </div>

        <h1 className="font-serif" style={{ fontSize: "1.8rem", fontWeight: 400, marginBottom: "0.5rem" }}>
          Upload PDF to Learn
        </h1>
        <p style={{ color: "var(--fg-muted)", fontSize: "0.9rem", marginBottom: "1.5rem", lineHeight: 1.5 }}>
          Upload a PDF and watch AI explain it step-by-step with animated whiteboard rendering.
        </p>

        <label style={{ display: "block", cursor: isUploading ? "wait" : "pointer" }}>
          <div
            style={{
              border: `2px dashed ${isUploading ? "var(--border)" : "rgba(0, 212, 184, 0.45)"}`,
              background: isUploading ? "rgba(255,255,255,0.02)" : "rgba(0, 212, 184, 0.05)",
              borderRadius: "14px",
              padding: "2rem 1.25rem",
              transition: "background 0.2s ease",
            }}
          >
            <input
              type="file"
              accept=".pdf"
              style={{ display: "none" }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handlePdfUpload(file);
              }}
              disabled={isUploading}
            />

            {isUploading ? (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "8px" }}>
                <Loader size={24} color="var(--teal)" />
                <span style={{ fontSize: "0.9rem", color: "var(--fg)" }}>Compiling & opening board…</span>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "8px" }}>
                <Upload size={22} color="var(--fg-muted)" />
                <span style={{ fontSize: "0.92rem", fontWeight: 600, color: "var(--fg)" }}>
                  Click to upload PDF here
                </span>
                <span style={{ fontSize: "0.78rem", color: "var(--fg-dim)" }}>PDF up to 50 MB</span>
              </div>
            )}
          </div>
        </label>

        {uploadError && (
          <div
            style={{
              marginTop: "1rem",
              padding: "0.75rem 1rem",
              borderRadius: "10px",
              background: "var(--danger-soft)",
              border: "1px solid rgba(239, 68, 68, 0.35)",
              display: "flex",
              gap: "8px",
              alignItems: "center",
              textAlign: "left",
              color: "#fecaca",
              fontSize: "0.85rem",
            }}
          >
            <AlertCircle size={16} color="var(--danger)" />
            <span>{uploadError}</span>
          </div>
        )}
      </div>
    </div>
  );
}
