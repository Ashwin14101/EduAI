"use client";

import React, { Component, ErrorInfo, ReactNode } from "react";
import { AlertCircle, RotateCcw } from "lucide-react";

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
  fallbackMessage?: string;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class SafeBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    errorMessage: "",
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, errorMessage: error?.message || "An unexpected error occurred" };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.warn("SafeBoundary caught:", error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            height: "100%",
            minHeight: "360px",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            background: "rgba(15, 17, 24, 0.7)",
            borderRadius: "16px",
            border: "1px solid var(--border)",
            padding: "2rem",
            textAlign: "center",
          }}
        >
          <div
            style={{
              padding: "12px",
              borderRadius: "999px",
              background: "rgba(255, 183, 0, 0.12)",
              color: "#ffb700",
              marginBottom: "1rem",
            }}
          >
            <AlertCircle size={28} />
          </div>
          <h3 style={{ fontSize: "1.15rem", fontWeight: 600, marginBottom: "0.5rem" }}>
            {this.props.fallbackTitle || "Visual Tool Paused"}
          </h3>
          <p
            style={{
              fontSize: "0.86rem",
              color: "var(--fg-muted)",
              maxWidth: "420px",
              lineHeight: 1.6,
              marginBottom: "1.25rem",
            }}
          >
            {this.props.fallbackMessage ||
              "This visual component could not initialize in your current browser configuration. Switch tabs above to continue your lesson seamlessly."}
          </p>
          {this.state.errorMessage && (
            <div
              style={{
                fontFamily: "var(--font-mono, monospace)",
                fontSize: "0.78rem",
                color: "#ff8b8b",
                background: "rgba(255, 75, 75, 0.08)",
                border: "1px solid rgba(255, 75, 75, 0.25)",
                padding: "8px 14px",
                borderRadius: "8px",
                marginBottom: "1rem",
                maxWidth: "500px",
                overflowX: "auto",
                whiteSpace: "pre-wrap",
              }}
            >
              {this.state.errorMessage}
            </div>
          )}
          <button
            onClick={() => this.setState({ hasError: false, errorMessage: "" })}
            className="btn"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              fontSize: "0.82rem",
              padding: "7px 16px",
              borderRadius: "999px",
            }}
          >
            <RotateCcw size={14} /> Retry canvas
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
