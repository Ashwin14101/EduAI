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
    <div className="min-h-screen bg-gradient-to-br from-slate-900 to-slate-950 flex items-center justify-center p-4">
      <div className="max-w-md w-full">
        <div className="bg-slate-800/60 border border-slate-700 rounded-2xl p-8 shadow-xl">
          <div className="flex justify-center mb-6">
            <div className="p-3 bg-cyan-500/10 rounded-lg">
              <Upload className="w-6 h-6 text-cyan-400" />
            </div>
          </div>

          <h1 className="text-2xl font-bold text-white text-center mb-2">
            Upload PDF to Learn
          </h1>
          <p className="text-slate-400 text-center text-sm mb-6">
            Upload a PDF and watch AI explain it step-by-step with animated whiteboard rendering
          </p>

          <label className="block">
            <div
              className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-colors ${
                isUploading
                  ? "border-slate-600 bg-slate-700/20"
                  : "border-cyan-500/40 bg-cyan-500/5 hover:bg-cyan-500/10"
              }`}
            >
              <input
                type="file"
                accept=".pdf"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handlePdfUpload(file);
                }}
                disabled={isUploading}
              />

              {isUploading ? (
                <div className="flex flex-col items-center gap-2">
                  <Loader className="w-6 h-6 text-cyan-400 animate-spin" />
                  <span className="text-sm text-slate-300">Uploading...</span>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2">
                  <Upload className="w-6 h-6 text-slate-400" />
                  <span className="text-sm font-medium text-slate-200">
                    Click to upload or drag PDF here
                  </span>
                  <span className="text-xs text-slate-500">PDF up to 50MB</span>
                </div>
              )}
            </div>
          </label>

          {uploadError && (
            <div className="mt-4 p-3 bg-red-500/10 border border-red-500/30 rounded-lg flex gap-2 items-start">
              <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
              <span className="text-sm text-red-200">{uploadError}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
