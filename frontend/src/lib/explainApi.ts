// Client for the board explainer (POST /api/v1/explain). Reuses the API base URL from api.ts.
import { getApiBaseUrl } from "./api";

export type ExplainLevel = "beginner" | "intermediate" | "advanced";

export interface ExplainStep {
  title: string;
  narration: string;
  writes: string[];
  formulas: string[];
}

export interface Explanation {
  title: string;
  level: string;
  steps: ExplainStep[];
}

export async function explainOnBoard(topic: string, level: ExplainLevel): Promise<Explanation> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/explain`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    body: JSON.stringify({ topic, level }),
  });
  if (!res.ok) {
    let detail = `Request failed (HTTP ${res.status})`;
    try {
      const body = (await res.json()) as { detail?: unknown };
      if (typeof body.detail === "string") detail = body.detail;
    } catch {
      // keep the generic message
    }
    throw new Error(detail);
  }
  return (await res.json()) as Explanation;
}

export type CheckStatus = "start" | "verified" | "mismatch" | "unverified";

export interface MathStep {
  latex: string;
  text: string;
  op: string;
  note: string;
  check: CheckStatus;
  check_detail: string | null;
}

export interface MathSolution {
  title: string;
  problem: string;
  level: string;
  steps: MathStep[];
  final_answer_latex: string;
  final_check: CheckStatus;
  verified_count: number;
  total_checks: number;
  plot: PlotOut | null;
  figure: FigureOut | null;
}

export interface FigureOut {
  kind: "triangle" | "circle";
  points: number[][];
  radius: number | null;
  labels: string[];
  sides: string[];
}

export interface PlotOut {
  label: string;
  expression_latex: string;
  x_min: number;
  x_max: number;
  y_min: number;
  y_max: number;
  points: number[][];
}

export async function solveMath(problem: string, level: ExplainLevel): Promise<MathSolution> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/explain/math`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    body: JSON.stringify({ problem, level }),
  });
  if (!res.ok) {
    let detail = `Request failed (HTTP ${res.status})`;
    try {
      const body = (await res.json()) as { detail?: unknown };
      if (typeof body.detail === "string") detail = body.detail;
    } catch {
      // keep the generic message
    }
    throw new Error(detail);
  }
  return (await res.json()) as MathSolution;
}
