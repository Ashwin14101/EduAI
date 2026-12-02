"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Upload,
  FileText,
  Search,
  CheckCircle2,
  ArrowRight,
  Sparkles,
  AlertTriangle,
  BookOpen,
  Play,
} from "lucide-react";
import {
  ingestMaterialFile,
  IngestedPackResult,
  listMaterials,
  PackSummary,
  searchMaterialChunks,
  SearchChunkHit,
} from "@/lib/api";
import { StudyMaterialsFSRS } from "@/components/labs/StudyMaterialsFSRS";

const SUBJECT_OPTIONS = [
  { id: "math", label: "Mathematics" },
  { id: "cs", label: "Coding & CS" },
  { id: "science", label: "Physics & Science" },
];

export default function MaterialsPage() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [subject, setSubject] = useState<string>("math");
  const [title, setTitle] = useState<string>("");
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [uploadError, setUploadError] = useState<string>("");
  const [compiledResult, setCompiledResult] = useState<IngestedPackResult | null>(null);

  const [packs, setPacks] = useState<PackSummary[]>([]);
  const [activePackId, setActivePackId] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [searchResults, setSearchResults] = useState<SearchChunkHit[]>([]);
  const [hasSearched, setHasSearched] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<"notes" | "flashcards">("notes");

  const refreshPacks = () => {
    listMaterials()
      .then((res) => {
        setPacks(res.packs);
        if (!activePackId && res.packs.length > 0) {
          setActivePackId(res.packs[0].pack_id);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    refreshPacks();
  }, []);

  const handleUpload = async () => {
    if (!selectedFile) return;
    setIsUploading(true);
    setUploadError("");
    try {
      const result = await ingestMaterialFile(selectedFile, subject, title);
      setCompiledResult(result);
      setActivePackId(result.pack_id);
      setSelectedFile(null);
      setTitle("");
      refreshPacks();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Could not read that file. Please try another PDF or Markdown note.");
    } finally {
      setIsUploading(false);
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePackId) return;
    setHasSearched(true);
    try {
      const res = await searchMaterialChunks(activePackId, searchQuery, 4);
      setSearchResults(res.results);
    } catch {
      setSearchResults([]);
    }
  };

  const handleClearAllNotes = async () => {
    if (!confirm("Are you sure you want to clear all uploaded notes? This action cannot be undone.")) {
      return;
    }
    try {
      // Call DELETE endpoint to clear all material packs
      const response = await fetch("/api/v1/materials/clear", { method: "DELETE" });
      if (response.ok) {
        setPacks([]);
        setActivePackId("");
        setSearchResults([]);
        setHasSearched(false);
      }
    } catch {
      alert("Failed to clear notes. Please try again.");
    }
  };

  return (
    <div className="container" style={{ maxWidth: "880px", paddingTop: "3.5rem", paddingBottom: "5rem" }}>
      <header className="section-header reveal reveal-1" style={{ textAlign: "center", marginBottom: "3rem" }}>
        <span className="section-label">Your Study Library</span>
        <h1 className="section-title">
          Upload Notes &amp; <span className="accent">Learn From Them</span>
        </h1>
        <p style={{ color: "var(--fg-muted)", fontSize: "1.05rem", maxWidth: "580px", margin: "0.75rem auto 0" }}>
          Add PDF textbooks, lecture slides, or Markdown study sheets. EduAI indexes every page so you can search quotes or ask questions directly from your material.
        </p>
      </header>

      {/* Clean Single-Focus Vertical Flow (Generous Breathing Room) */}
      <div style={{ display: "flex", flexDirection: "column", gap: "2.25rem" }}>
        {/* Card 1: Friendly Upload Box */}
        <section className="card reveal reveal-2" style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <Upload size={18} color="var(--accent-bright)" />
            <h2 className="font-serif" style={{ fontSize: "1.45rem", fontWeight: 400 }}>
              Add New Study Material
            </h2>
          </div>

          <div
            onClick={() => fileInputRef.current?.click()}
            style={{
              border: "1.5px dashed rgba(255, 183, 0, 0.4)",
              background: "rgba(255, 183, 0, 0.035)",
              borderRadius: "14px",
              padding: "2.25rem 1.5rem",
              textAlign: "center",
              cursor: "pointer",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: "10px",
              transition: "background 180ms ease, border-color 180ms ease",
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.md,.txt"
              style={{ display: "none" }}
              onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
            />
            <FileText size={28} color="var(--accent-bright)" />
            <div style={{ fontSize: "1rem", fontWeight: 500, color: "var(--fg)" }}>
              {selectedFile ? selectedFile.name : "Choose a PDF, Markdown (.md), or Text file"}
            </div>
            <div style={{ fontSize: "0.84rem", color: "var(--fg-muted)" }}>
              {selectedFile
                ? `${(selectedFile.size / 1024).toFixed(1)} KB selected`
                : "Click anywhere here to browse your computer"}
            </div>
          </div>

          {/* Friendly Pill Tabs for Subject + Title */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
              {SUBJECT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSubject(opt.id)}
                  style={{
                    padding: "7px 14px",
                    borderRadius: "999px",
                    border: subject === opt.id ? "1px solid var(--accent-bright)" : "1px solid var(--border)",
                    background: subject === opt.id ? "var(--accent-soft)" : "rgba(255,255,255,0.03)",
                    color: subject === opt.id ? "var(--accent-bright)" : "var(--fg-muted)",
                    fontSize: "0.84rem",
                    fontWeight: 500,
                    cursor: "pointer",
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Give these notes a title (optional)..."
              style={{
                flex: 1,
                minWidth: "220px",
                padding: "9px 14px",
                background: "#090a0e",
                border: "1px solid var(--border-strong)",
                borderRadius: "10px",
                color: "var(--fg)",
                fontSize: "0.9rem",
              }}
            />

            <button
              onClick={handleUpload}
              disabled={!selectedFile || isUploading}
              className="btn btn-primary"
              style={{ padding: "9px 20px", borderRadius: "999px" }}
            >
              <Sparkles size={14} />
              {isUploading ? "Reading Pages..." : "Add to Library"}
            </button>
          </div>

          {uploadError && (
            <div style={{ display: "flex", alignItems: "center", gap: "8px", padding: "10px 14px", borderRadius: "10px", background: "var(--danger-soft)", color: "var(--danger)", fontSize: "0.86rem" }}>
              <AlertTriangle size={15} /> {uploadError}
            </div>
          )}

          {compiledResult && (
            <div
              style={{
                background: "rgba(0, 212, 184, 0.08)",
                border: "1px solid rgba(0, 212, 184, 0.35)",
                borderRadius: "12px",
                padding: "14px 16px",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "12px",
              }}
            >
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 600, color: "var(--fg)" }}>
                  <CheckCircle2 size={16} color="var(--teal)" /> Added &quot;{compiledResult.title}&quot; ({compiledResult.total_chunks} sections indexed)
                </div>
                <p style={{ fontSize: "0.84rem", color: "var(--fg-muted)", marginTop: "2px" }}>
                  Ready to search below or ask EduAI directly using these notes.
                </p>
              </div>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <Link
                  href={`/explain?q=${encodeURIComponent(`Explain ${compiledResult.title} on the OneNote board with formulas and key notes`)}&pack=${encodeURIComponent(compiledResult.pack_id)}`}
                  className="btn btn-primary"
                  style={{ borderRadius: "999px" }}
                >
                  Write on OneNote AI <ArrowRight size={14} />
                </Link>
                <Link
                  href={`/?q=${encodeURIComponent(`Explain ${compiledResult.title} on the whiteboard step by step`)}&pack=${encodeURIComponent(compiledResult.pack_id)}`}
                  className="btn btn-teal"
                  style={{ borderRadius: "999px" }}
                >
                  Explain on Whiteboard <ArrowRight size={14} />
                </Link>
              </div>
            </div>
          )}
        </section>

        {/* Tab Navigation Bar */}
        <div style={{ display: "flex", gap: "12px", borderBottom: "1px solid var(--border)", paddingBottom: "12px" }}>
          <button
            onClick={() => setActiveTab("notes")}
            className={`btn ${activeTab === "notes" ? "btn-primary" : ""}`}
            style={{
              padding: "8px 18px",
              borderRadius: "999px",
              background: activeTab === "notes" ? undefined : "rgba(255,255,255,0.03)",
              border: activeTab === "notes" ? undefined : "1px solid var(--border)",
            }}
          >
            <BookOpen size={16} /> Uploaded Notes & Search ({packs.length})
          </button>
          <button
            onClick={() => setActiveTab("flashcards")}
            className={`btn ${activeTab === "flashcards" ? "btn-primary" : ""}`}
            style={{
              padding: "8px 18px",
              borderRadius: "999px",
              background: activeTab === "flashcards" ? undefined : "rgba(255,255,255,0.03)",
              border: activeTab === "flashcards" ? undefined : "1px solid var(--border)",
            }}
          >
            <Sparkles size={16} /> Smart Flashcards & FSRS
          </button>
        </div>

        {/* Card 2: Your Notes + Instant Page Search (Shown when activeTab === "notes") */}
        {activeTab === "notes" && (
          <section className="card reveal reveal-3" style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <Search size={18} color="var(--teal)" />
                <h2 className="font-serif" style={{ fontSize: "1.45rem", fontWeight: 400 }}>
                  Your Uploaded Notes ({packs.length})
                </h2>
              </div>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                {packs.length > 0 && (
                  <button
                    onClick={handleClearAllNotes}
                    className="btn"
                    style={{ padding: "6px 14px", fontSize: "0.8rem", borderRadius: "999px", background: "rgba(239, 68, 68, 0.1)", color: "#ef4444", border: "1px solid rgba(239, 68, 68, 0.3)" }}
                  >
                    Clear All Notes
                  </button>
                )}
                {activePackId && (
                  <>
                    <Link
                      href={`/?q=${encodeURIComponent(packs.find((p) => p.pack_id === activePackId)?.title || "Study Pack")}&pack=${encodeURIComponent(activePackId)}&lecture=1`}
                      className="btn btn-primary"
                      style={{ padding: "6px 14px", fontSize: "0.8rem", borderRadius: "999px" }}
                    >
                      <Play size={13} /> Full Lesson
                    </Link>
                    <Link
                      href={`/explain?q=${encodeURIComponent(`Explain ${packs.find((p) => p.pack_id === activePackId)?.title || "Study Pack"} step by step on the OneNote board`)}&pack=${encodeURIComponent(activePackId)}`}
                      className="btn"
                      style={{ padding: "6px 14px", fontSize: "0.8rem", borderRadius: "999px", borderColor: "rgba(0, 212, 184, 0.35)" }}
                    >
                      Write on OneNote AI <ArrowRight size={13} />
                    </Link>
                    <Link
                      href={`/?q=${encodeURIComponent(`Explain ${packs.find((p) => p.pack_id === activePackId)?.title || "Study Pack"} on the whiteboard step by step`)}&pack=${encodeURIComponent(activePackId)}`}
                      className="btn btn-teal"
                      style={{ padding: "6px 14px", fontSize: "0.8rem", borderRadius: "999px" }}
                    >
                      Explain on Whiteboard <ArrowRight size={13} />
                    </Link>
                  </>
                )}
              </div>
            </div>

          {packs.length === 0 ? (
            <div style={{ padding: "2rem", textAlign: "center", borderRadius: "12px", background: "rgba(255,255,255,0.02)", border: "1px solid var(--border)", color: "var(--fg-muted)" }}>
              <BookOpen size={24} color="var(--fg-dim)" style={{ marginBottom: "8px" }} />
              <p>You haven&apos;t uploaded any notes yet. Drop a PDF or `.md` file above to get started!</p>
            </div>
          ) : (
            <>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                {packs.map((p) => {
                  const selected = p.pack_id === activePackId;
                  return (
                    <button
                      key={p.pack_id}
                      onClick={() => {
                        setActivePackId(p.pack_id);
                        setSearchResults([]);
                        setHasSearched(false);
                      }}
                      style={{
                        padding: "9px 14px",
                        borderRadius: "10px",
                        border: selected ? "1px solid var(--teal)" : "1px solid var(--border)",
                        background: selected ? "var(--teal-soft)" : "rgba(255,255,255,0.025)",
                        color: selected ? "var(--teal)" : "var(--fg)",
                        fontSize: "0.86rem",
                        fontWeight: 500,
                        cursor: "pointer",
                        textAlign: "left",
                      }}
                    >
                      {p.title}{" "}
                      <span style={{ opacity: 0.7, fontSize: "0.78rem" }}>({p.total_chunks} pages/sections)</span>
                    </button>
                  );
                })}
              </div>

              <form onSubmit={handleSearch} style={{ display: "flex", gap: "10px" }}>
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search inside selected notes (e.g. 'quorum', 'attention', 'theorem')..."
                  style={{
                    flex: 1,
                    padding: "11px 14px",
                    background: "#090a0e",
                    border: "1px solid var(--border-strong)",
                    borderRadius: "10px",
                    color: "var(--fg)",
                    fontSize: "0.92rem",
                  }}
                />
                <button type="submit" className="btn btn-teal" style={{ padding: "10px 18px", borderRadius: "10px" }}>
                  Find in Notes
                </button>
              </form>

              {hasSearched && (
                <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                  {searchResults.length === 0 ? (
                    <p style={{ fontSize: "0.86rem", color: "var(--fg-muted)" }}>
                      No exact keyword matches found — try a simpler word from your notes.
                    </p>
                  ) : (
                    searchResults.map((hit) => (
                      <div
                        key={hit.chunk_id}
                        style={{
                          padding: "14px 16px",
                          borderRadius: "10px",
                          background: "rgba(255,255,255,0.03)",
                          border: "1px solid var(--border)",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                          <strong style={{ fontSize: "0.92rem", color: "var(--fg)" }}>{hit.heading}</strong>
                          <span className="badge badge-amber">Page {hit.page}</span>
                        </div>
                        <p style={{ fontSize: "0.86rem", color: "var(--fg-muted)", lineHeight: 1.6 }}>{hit.snippet}</p>
                      </div>
                    ))
                  )}
                </div>
              )}
            </>
          )}
        </section>
        )}

        {/* Card 3: MIT FSRS Flashcards & Study Guide Compiler (Shown when activeTab === "flashcards") */}
        {activeTab === "flashcards" && (
          <StudyMaterialsFSRS packs={packs} selectedPackId={activePackId} />
        )}
      </div>
    </div>
  );
}
