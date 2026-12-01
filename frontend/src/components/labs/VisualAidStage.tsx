"use client";

import React, { useEffect, useState } from "react";
import { Image as ImageIcon, Sparkles, RefreshCw, Download } from "lucide-react";
import { generateVisualImageApi } from "@/lib/api";

export interface VisualAidStageProps {
  topic: string;
  initialPrompt?: string;
  initialImageUrl?: string;
}

export function VisualAidStage({ topic, initialPrompt = "", initialImageUrl = "" }: VisualAidStageProps) {
  const [prompt, setPrompt] = useState(initialPrompt || `Clean detailed educational diagram illustrating: ${topic}`);
  const [imageUrl, setImageUrl] = useState(initialImageUrl);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [lastTopic, setLastTopic] = useState("");

  const generateNow = async (targetPrompt: string) => {
    if (!targetPrompt.trim() || isLoading) return;
    setIsLoading(true);
    setError("");
    try {
      const res = await generateVisualImageApi(targetPrompt.trim());
      if (res.image_data_url) {
        setImageUrl(res.image_data_url);
      } else {
        setError(res.error || "Image gateway returned no image");
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to generate visual");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (initialImageUrl) {
      setImageUrl(initialImageUrl);
      setLastTopic(topic);
      return;
    }
    const nextPrompt = initialPrompt || `Clean dark-slate educational diagram explaining ${topic} with clear visual annotations`;
    setPrompt(nextPrompt);
    if (topic && topic !== lastTopic) {
      setLastTopic(topic);
      generateNow(nextPrompt);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topic, initialPrompt, initialImageUrl]);

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", borderRadius: "16px", overflow: "hidden", border: "1px solid var(--border)", background: "#0b0c10" }}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          generateNow(prompt);
        }}
        style={{
          display: "flex",
          gap: "8px",
          padding: "10px 14px",
          borderBottom: "1px solid var(--border)",
          background: "rgba(15, 17, 24, 0.96)",
          alignItems: "center",
        }}
      >
        <Sparkles size={15} color="#ffb700" />
        <input
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Describe any custom visual diagram to generate live…"
          style={{
            flex: 1,
            background: "#090a0e",
            border: "1px solid var(--border-strong)",
            borderRadius: "9px",
            padding: "7px 12px",
            color: "var(--fg)",
            fontSize: "0.82rem",
            outline: "none",
          }}
        />
        <button type="submit" disabled={isLoading || !prompt.trim()} className="btn btn-primary" style={{ padding: "7px 14px", fontSize: "0.8rem", borderRadius: "9px" }}>
          <RefreshCw size={13} /> {isLoading ? "Generating…" : "Render Visual"}
        </button>
      </form>

      <div style={{ flex: 1, minHeight: 0, display: "flex", alignItems: "center", justifyContent: "center", padding: "1.25rem", position: "relative", overflow: "auto" }}>
        {isLoading ? (
          <div className="thinking-shimmer" style={{ padding: "2rem 2.5rem", borderRadius: "16px", border: "1px solid var(--border)", textAlign: "center", color: "#ffb700" }}>
            <Sparkles size={24} style={{ marginBottom: "0.5rem" }} />
            <div style={{ fontWeight: 600 }}>Generating Live Educational Illustration…</div>
            <div style={{ fontSize: "0.78rem", color: "var(--fg-muted)", marginTop: "4px" }}>Powered by Gemini Flash Image via OmniRoute</div>
          </div>
        ) : imageUrl ? (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "12px", maxWidth: "100%", maxHeight: "100%" }}>
            <img
              src={imageUrl}
              alt={prompt}
              style={{
                maxWidth: "100%",
                maxHeight: "62vh",
                borderRadius: "14px",
                border: "1px solid var(--border)",
                objectFit: "contain",
              }}
            />
            <a
              href={imageUrl}
              download={`eduai_visual_${Date.now()}.jpg`}
              className="btn"
              style={{ padding: "6px 12px", fontSize: "0.78rem", borderRadius: "999px" }}
            >
              <Download size={13} /> Download Illustration
            </a>
          </div>
        ) : (
          <div style={{ textAlign: "center", maxWidth: "400px", color: "var(--fg-muted)" }}>
            <ImageIcon size={32} color="#ffb700" style={{ marginBottom: "0.6rem" }} />
            <div style={{ fontWeight: 600, color: "var(--fg)", marginBottom: "0.35rem" }}>Live Visual Diagram Engine</div>
            <p style={{ fontSize: "0.82rem", lineHeight: 1.5 }}>
              {error || "Click Render Visual above to generate an exact AI diagram tailored to your topic."}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
