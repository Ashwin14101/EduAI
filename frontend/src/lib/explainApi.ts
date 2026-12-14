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

/** A lesson read from a PDF, with how much of the document it covers. */
export interface PdfLesson extends Explanation {
  source: string;
  pages_covered: number[];
  pages_total: number;
  chunks_total: number;
  chunks_attempted: number;
  chunks_explained: number;
}

/** Upload a PDF and get a whiteboard lesson on its first sections (POST /api/v1/explain/pdf). */
export async function explainPdf(file: File, level: ExplainLevel): Promise<PdfLesson> {
  const form = new FormData();
  form.append("file", file);
  form.append("level", level);
  const res = await fetch(`${getApiBaseUrl()}/api/v1/explain/pdf`, {
    method: "POST",
    cache: "no-store",
    body: form,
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
  return (await res.json()) as PdfLesson;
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

export interface BoardToolCall {
  tool: string;
  args: Record<string, unknown>;
}

export interface BoardAgentStep {
  step_number: number;
  title: string;
  narration: string;
  tool_calls: BoardToolCall[];
}

export interface BoardAgentResponse {
  summary: string;
  steps: BoardAgentStep[];
  next_subtopic?: string;
  cursor_y?: number;
  source: string;
}

export interface BoardAgentRequestPayload {
  prompt: string;
  board_items: Array<Record<string, unknown>>;
  page_index: number;
  level: ExplainLevel;
  active_pack_id?: string | null;
  history?: Array<{ role: string; content: string }>;
  verify_math?: boolean;
  cursor_y?: number | null;
  lecture_mode?: boolean;
  part_number?: number;
}

export interface BoardAgentDoneMeta {
  summary: string;
  totalSteps: number;
  nextSubtopic: string;
  cursorY: number;
}

async function readErrorDetail(res: Response): Promise<string> {
  let detail = `Request failed (HTTP ${res.status})`;
  try {
    const body = (await res.json()) as { detail?: unknown };
    if (typeof body.detail === "string") detail = body.detail;
  } catch {
    // keep generic message
  }
  return detail;
}

export async function runBoardAgent(payload: BoardAgentRequestPayload): Promise<BoardAgentResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/explain/agent`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await readErrorDetail(res));
  return (await res.json()) as BoardAgentResponse;
}

export interface StreamBoardAgentCallbacks {
  signal?: AbortSignal;
  onStep: (step: BoardAgentStep) => void;
  onDone: (meta: BoardAgentDoneMeta) => void;
  onError: (detail: string) => void;
}

/** Stream OneNote board tool steps via SSE, falling back to single JSON if stream unavailable. */
export async function streamBoardAgent(
  payload: BoardAgentRequestPayload,
  callbacks: StreamBoardAgentCallbacks
): Promise<void> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/explain/agent/stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    signal: callbacks.signal,
    body: JSON.stringify(payload),
  });
  if (!res.ok || !res.body) {
    if (!res.ok) throw new Error(await readErrorDetail(res));
    const full = await runBoardAgent(payload);
    full.steps.forEach(callbacks.onStep);
    callbacks.onDone({
      summary: full.summary,
      totalSteps: full.steps.length,
      nextSubtopic: full.next_subtopic || "",
      cursorY: typeof full.cursor_y === "number" ? full.cursor_y : 96,
    });
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let gotDone = false;

  const handleEvent = (rawBlock: string) => {
    let eventName = "message";
    const dataLines: string[] = [];
    for (const line of rawBlock.split("\n")) {
      if (line.startsWith("event:")) eventName = line.slice(6).trim();
      else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
    }
    const rawData = dataLines.join("\n");
    if (!rawData) return;
    if (eventName === "step") {
      try {
        callbacks.onStep(JSON.parse(rawData) as BoardAgentStep);
      } catch {
        // ignore malformed partial frame
      }
    } else if (eventName === "done") {
      gotDone = true;
      try {
        const parsed = JSON.parse(rawData) as {
          summary?: string;
          total_steps?: number;
          next_subtopic?: string;
          cursor_y?: number;
        };
        callbacks.onDone({
          summary: parsed.summary || "Done writing on the board.",
          totalSteps: parsed.total_steps ?? 0,
          nextSubtopic: parsed.next_subtopic || "",
          cursorY: typeof parsed.cursor_y === "number" ? parsed.cursor_y : 96,
        });
      } catch {
        callbacks.onDone({
          summary: "Done writing on the board.",
          totalSteps: 0,
          nextSubtopic: "",
          cursorY: 96,
        });
      }
    } else if (eventName === "error") {
      gotDone = true;
      try {
        const parsed = JSON.parse(rawData) as { detail?: string };
        callbacks.onError(parsed.detail || "Could not write on the board.");
      } catch {
        callbacks.onError("Could not write on the board.");
      }
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let sepIdx = buffer.indexOf("\n\n");
    while (sepIdx !== -1) {
      const block = buffer.slice(0, sepIdx).trim();
      buffer = buffer.slice(sepIdx + 2);
      if (block) handleEvent(block);
      sepIdx = buffer.indexOf("\n\n");
    }
  }
  if (buffer.trim()) handleEvent(buffer.trim());
  if (!gotDone) {
    callbacks.onDone({
      summary: "Finished writing on the board.",
      totalSteps: 0,
      nextSubtopic: "",
      cursorY: 96,
    });
  }
}

export interface OneNoteLectureChapter {
  chapter_number: number;
  title: string;
  estimated_minutes: number;
  focus_objective: string;
  prompt: string;
}

export interface OneNoteLecturePlanResponse {
  topic: string;
  total_estimated_minutes: number;
  chapters: OneNoteLectureChapter[];
  source: string;
}

export async function planOneNoteLecture(payload: {
  topic: string;
  level: ExplainLevel;
  target_minutes?: number;
  chapter_count?: number;
  active_pack_id?: string | null;
  completed_titles?: string[];
}): Promise<OneNoteLecturePlanResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/explain/lecture/plan`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await readErrorDetail(res));
  return (await res.json()) as OneNoteLecturePlanResponse;
}

export interface PartFlashcard {
  id: string;
  part_number: number;
  tag: string;
  front: string;
  back: string;
  formula_latex: string;
}

export interface PartCheckpointResponse {
  part_number: number;
  part_title: string;
  agent_thought: string;
  check_question: string;
  spoken_prompt: string;
  hint: string;
  quick_options: string[];
  flashcards: PartFlashcard[];
  next_subtopic: string;
  saved_records_summary?: string;
  source: string;
}

export async function fetchPartCheckpoint(payload: {
  topic: string;
  part_number: number;
  part_title: string;
  level: ExplainLevel;
  summary: string;
  step_notes: string[];
  next_subtopic?: string;
  active_pack_id?: string | null;
}): Promise<PartCheckpointResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/explain/checkpoint`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await readErrorDetail(res));
  return (await res.json()) as PartCheckpointResponse;
}

export interface MasteryEvalResponse {
  understood: boolean;
  mastery_score: number;
  agent_thought: string;
  diagnosis: string;
  spoken_feedback: string;
  remediation_board_prompt: string;
  follow_up_question: string;
  follow_up_options: string[];
  saved_records_summary?: string;
}

export async function evaluatePartMastery(payload: {
  topic: string;
  part_number: number;
  part_title: string;
  level: ExplainLevel;
  part_summary: string;
  check_question: string;
  student_answer: string;
  attempt_number: number;
}): Promise<MasteryEvalResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/explain/mastery-eval`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await readErrorDetail(res));
  return (await res.json()) as MasteryEvalResponse;
}
