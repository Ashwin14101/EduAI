"use client";

import React, { useState } from "react";
import { Sparkles, Brain, Compass, BookOpen, RefreshCw, CheckCircle, Network } from "lucide-react";
import { getApiBaseUrl } from "@/lib/api";

export interface StudentProfile {
  studentId: string;
  masteryScore: number;
  learningStyle: "visual" | "intuition_first" | "step_by_step" | "concise";
  analogyDomain: "robotics" | "gaming" | "finance" | "cricket";
  personaSlug: "intuition_storyteller" | "step_by_step_mentor" | "formal_proof_tutor" | "hinglish_peer_tutor" | "socratic_challenger";
  targetConcept: string;
}

export interface GeneratedMaterial {
  title: string;
  difficulty: string;
  anchorFormula: string;
  analogyText: string;
  mermaidDiagram: string;
  checkpoints: string[];
}

export interface PersonalizationPanelProps {
  apiBaseUrl?: string;
  selectedTopic?: string;
  onMaterialLoaded?: (material: GeneratedMaterial) => void;
  onApplyFormula?: (formula: string) => void;
  onInjectMermaid?: (diagram: string) => void;
}

export function PersonalizationPanel({
  apiBaseUrl,
  selectedTopic,
  onMaterialLoaded,
  onApplyFormula,
  onInjectMermaid,
}: PersonalizationPanelProps) {
  const [profile, setProfile] = useState<StudentProfile>({
    studentId: "student-101",
    masteryScore: 0.55,
    learningStyle: "visual",
    analogyDomain: "robotics",
    personaSlug: "intuition_storyteller",
    targetConcept: selectedTopic || "gradient_descent",
  });

  const activeTopic = selectedTopic || profile.targetConcept;

  const [isLoadingMaterial, setIsLoadingMaterial] = useState(false);
  const [isLoadingHint, setIsLoadingHint] = useState(false);
  const [material, setMaterial] = useState<GeneratedMaterial | null>(null);
  const [hintResponse, setHintResponse] = useState<{
    explanation: string;
    nextHint: string;
    pedagogicalAction: string;
  } | null>(null);
  const [statusMessage, setStatusMessage] = useState("");

  const resolveApi = () => apiBaseUrl || getApiBaseUrl();

  const handleGenerateMaterial = async () => {
    setIsLoadingMaterial(true);
    setStatusMessage("Synthesizing personalized lesson via OmniRoute...");
    try {
      const res = await fetch(`${resolveApi()}/api/v1/personalization/materials`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject: "math",
          topic: activeTopic,
          subgoal: "Build intuition, render whiteboard diagram, and solve 1 guided step.",
          profile: {
            student_id: profile.studentId,
            preferred_lang: profile.personaSlug === "hinglish_peer_tutor" ? "hinglish" : "en",
            learning_style: profile.learningStyle,
            analogy_domain: profile.analogyDomain,
            mastery_level: profile.masteryScore,
            persona_slug: profile.personaSlug,
          },
        }),
      });

      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const generated: GeneratedMaterial = {
        title: data.title || `Adaptive Guide: ${activeTopic}`,
        difficulty: data.difficulty_level || "faded_scaffold",
        anchorFormula: data.key_formula_latex || "\\theta_{t+1} = \\theta_t - \\eta \\nabla J(\\theta_t)",
        analogyText: data.personalized_hook || "Descending the steepest slope down a canyon.",
        mermaidDiagram: data.board_mermaid_diagram || "flowchart LR\n  A[Measure Slope] --> B[Step Opposite Gradient]",
        checkpoints:
          Array.isArray(data.explanation_steps) && data.explanation_steps.length > 0
            ? data.explanation_steps
            : ["Compute gradient vector", "Scale by learning rate", "Update parameters"],
      };
      setMaterial(generated);
      onMaterialLoaded?.(generated);
      onApplyFormula?.(generated.anchorFormula);
      setStatusMessage("Personalized pack loaded via OmniRoute.");
    } catch {
      const fallback: GeneratedMaterial = {
        title: `${activeTopic.replace(/_/g, " ").toUpperCase()} · ${profile.analogyDomain.toUpperCase()} Edition`,
        difficulty:
          profile.masteryScore < 0.35
            ? "foundational_guided"
            : profile.masteryScore < 0.75
            ? "faded_scaffold"
            : "challenge_extension",
        anchorFormula: "\\theta_{t+1} = \\theta_t - \\eta \\nabla_{\\theta} J(\\theta_t)",
        analogyText:
          profile.analogyDomain === "robotics"
            ? "Like an autonomous rover wheel controller descending a canyon gradient without tipping over on steep slopes."
            : profile.analogyDomain === "gaming"
            ? "Like a physics engine sliding a marble down a parabolic friction bowl toward lowest potential energy."
            : profile.analogyDomain === "cricket"
            ? "Like adjusting bowling line and length ball-by-ball to minimize batter scoring error."
            : "Like rebalancing portfolio weights step-by-step along the minimum-variance frontier.",
        mermaidDiagram: `flowchart LR\n  A[${activeTopic}] --> B[Check Gradient]\n  B --> C[Update Step - eta * grad]`,
        checkpoints: [
          "Verify gradient vector points uphill (+)",
          "Invert direction (-) to minimize loss J(theta)",
          "Tune learning rate eta to avoid divergence",
        ],
      };
      setMaterial(fallback);
      onMaterialLoaded?.(fallback);
      onApplyFormula?.(fallback.anchorFormula);
      setStatusMessage("Offline preview mode — local adaptive scaffold generated.");
    } finally {
      setIsLoadingMaterial(false);
    }
  };

  const handleRequestHint = async () => {
    setIsLoadingHint(true);
    try {
      const res = await fetch(`${resolveApi()}/api/v1/personalization/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject: "math",
          topic: activeTopic,
          student_work: "theta_next = theta_prev + eta * grad",
          verifier_fact: "Sign error: adding gradient increases loss instead of minimizing it.",
          profile: {
            student_id: profile.studentId,
            preferred_lang: profile.personaSlug === "hinglish_peer_tutor" ? "hinglish" : "en",
            learning_style: profile.learningStyle,
            analogy_domain: profile.analogyDomain,
            mastery_level: profile.masteryScore,
            persona_slug: profile.personaSlug,
          },
        }),
      });

      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setHintResponse({
        explanation: data.explanation,
        nextHint: data.next_hint,
        pedagogicalAction: data.board_suggestion || "faded_scaffold",
      });
    } catch {
      setHintResponse({
        explanation:
          profile.learningStyle === "visual"
            ? "Watch the red gradient arrow in the 3D scene: adding +eta * grad moves uphill toward red peaks instead of the cyan valley."
            : "Since the gradient points toward steepest ascent, subtracting eta * grad guarantees movement toward lower error.",
        nextHint: "Swap the '+' operator to '-' in your parameter update rule, then test Step on the 3D plot.",
        pedagogicalAction: "faded_scaffold",
      });
    } finally {
      setIsLoadingHint(false);
    }
  };

  const selectStyle: React.CSSProperties = {
    width: "100%",
    padding: "8px 10px",
    background: "#0d0f14",
    border: "1px solid var(--border-strong)",
    borderRadius: "7px",
    color: "var(--fg)",
    fontSize: "0.82rem",
    fontFamily: "var(--font-sans)",
  };

  return (
    <div className="card" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          borderBottom: "1px solid var(--border)",
          paddingBottom: "12px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <Sparkles size={16} color="var(--accent-bright)" />
          <h3 className="font-serif" style={{ fontSize: "1.2rem", fontWeight: 400, margin: 0 }}>
            Educator Persona &amp; Adaptive Tutor
          </h3>
        </div>
        <span className="badge badge-amber">ACTIVE TOPIC: {activeTopic.slice(0, 22)}</span>
      </div>

      {/* Persona + Modality + Analogy Grid */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: "10px" }}>
        <div>
          <label className="font-mono" style={{ display: "block", fontSize: "0.7rem", color: "var(--fg-muted)", marginBottom: "5px" }}>
            EDUCATOR PERSONA
          </label>
          <select
            value={profile.personaSlug}
            onChange={(e) => setProfile((p) => ({ ...p, personaSlug: e.target.value as StudentProfile["personaSlug"] }))}
            style={selectStyle}
          >
            <option value="intuition_storyteller">Intuition Storyteller</option>
            <option value="step_by_step_mentor">Step-by-Step Mentor</option>
            <option value="formal_proof_tutor">Formal Proof Rigor</option>
            <option value="hinglish_peer_tutor">Hinglish Peer Tutor</option>
            <option value="socratic_challenger">Socratic Challenger</option>
          </select>
        </div>

        <div>
          <label className="font-mono" style={{ display: "block", fontSize: "0.7rem", color: "var(--fg-muted)", marginBottom: "5px" }}>
            LEARNING STYLE
          </label>
          <select
            value={profile.learningStyle}
            onChange={(e) => setProfile((p) => ({ ...p, learningStyle: e.target.value as StudentProfile["learningStyle"] }))}
            style={selectStyle}
          >
            <option value="visual">Visual (3D + Diagrams)</option>
            <option value="intuition_first">Intuition First</option>
            <option value="step_by_step">Step-by-Step Worked</option>
            <option value="concise">Concise Summary</option>
          </select>
        </div>

        <div>
          <label className="font-mono" style={{ display: "block", fontSize: "0.7rem", color: "var(--fg-muted)", marginBottom: "5px" }}>
            ANALOGY DOMAIN
          </label>
          <select
            value={profile.analogyDomain}
            onChange={(e) => setProfile((p) => ({ ...p, analogyDomain: e.target.value as StudentProfile["analogyDomain"] }))}
            style={selectStyle}
          >
            <option value="robotics">Robotics &amp; Rovers</option>
            <option value="gaming">Game Physics</option>
            <option value="finance">Quant Finance</option>
            <option value="cricket">Cricket Strategy</option>
          </select>
        </div>
      </div>

      {/* Mastery Level Slider */}
      <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span className="font-mono" style={{ fontSize: "0.72rem", color: "var(--fg-muted)" }}>
            BKT MASTERY &amp; COGNITIVE LOAD FADING
          </span>
          <span
            className="font-mono"
            style={{
              fontSize: "0.76rem",
              fontWeight: 600,
              color: profile.masteryScore > 0.74 ? "var(--teal)" : "var(--accent-bright)",
            }}
          >
            {(profile.masteryScore * 100).toFixed(0)}% ·{" "}
            {profile.masteryScore < 0.35 ? "Foundational" : profile.masteryScore < 0.75 ? "Faded Scaffold" : "Challenge"}
          </span>
        </div>
        <input
          type="range"
          min="0.1"
          max="0.95"
          step="0.05"
          value={profile.masteryScore}
          onChange={(e) => setProfile((p) => ({ ...p, masteryScore: parseFloat(e.target.value) }))}
          style={{ accentColor: "var(--accent-bright)", width: "100%", cursor: "pointer" }}
        />
      </div>

      {/* Actions */}
      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
        <button
          onClick={handleGenerateMaterial}
          disabled={isLoadingMaterial}
          className="btn btn-primary"
          style={{ flex: 1 }}
        >
          <BookOpen size={14} />
          {isLoadingMaterial ? "Compiling..." : "Generate Adaptive Guide"}
        </button>
        <button onClick={handleRequestHint} disabled={isLoadingHint} className="btn">
          {isLoadingHint ? <RefreshCw size={14} /> : <Brain size={14} />}
          Socratic Hint
        </button>
      </div>

      {statusMessage && (
        <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--fg-muted)" }}>
          {statusMessage}
        </div>
      )}

      {material && (
        <div
          style={{
            background: "rgba(255, 255, 255, 0.025)",
            border: "1px solid rgba(255, 183, 0, 0.28)",
            borderRadius: "9px",
            padding: "12px",
            display: "flex",
            flexDirection: "column",
            gap: "8px",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
            <strong style={{ fontSize: "0.88rem", color: "var(--fg)" }}>{material.title}</strong>
            <span className="badge badge-teal">{material.difficulty}</span>
          </div>
          <p style={{ fontSize: "0.82rem", color: "var(--fg-muted)", lineHeight: 1.5 }}>{material.analogyText}</p>
          <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
            {material.checkpoints.map((cp, idx) => (
              <div key={idx} style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.78rem", color: "#d1d5db" }}>
                <CheckCircle size={12} color="var(--teal)" />
                <span>{cp}</span>
              </div>
            ))}
          </div>
          {onInjectMermaid && (
            <button
              onClick={() => onInjectMermaid(material.mermaidDiagram)}
              className="btn btn-teal"
              style={{ marginTop: "4px", fontSize: "0.75rem", padding: "6px 10px" }}
            >
              <Network size={13} /> Push Concept Diagram to Excalidraw Board
            </button>
          )}
        </div>
      )}

      {hintResponse && (
        <div
          style={{
            background: "var(--accent-soft)",
            border: "1px solid rgba(255, 183, 0, 0.35)",
            borderRadius: "9px",
            padding: "12px",
            display: "flex",
            flexDirection: "column",
            gap: "6px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "6px", color: "var(--accent-bright)", fontSize: "0.8rem", fontWeight: 600 }}>
            <Compass size={14} /> Socratic Guardrail Feedback
          </div>
          <p style={{ fontSize: "0.82rem", color: "var(--fg)", lineHeight: 1.5 }}>{hintResponse.explanation}</p>
          <div
            style={{
              padding: "6px 10px",
              background: "#0b0c10",
              borderRadius: "6px",
              fontSize: "0.78rem",
              color: "var(--accent-bright)",
              borderLeft: "3px solid var(--accent-bright)",
            }}
          >
            <strong>Next Hint:</strong> {hintResponse.nextHint}
          </div>
        </div>
      )}
    </div>
  );
}
