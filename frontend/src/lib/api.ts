export interface HealthStatus {
  status: string;
  version: string;
  database: string;
  redis: string;
}

export interface SkillNode {
  id: number;
  name: string;
  prerequisites_json: number[];
  description?: string;
  estimated_hours?: number;
}

export interface SubjectRoadmap {
  subject: string;
  total_skills: number;
  skills: SkillNode[];
  topological_order: number[];
  source_file?: string;
  load_ms?: number;
}

export interface RoadmapsResponse {
  subjects: string[];
  roadmaps: Record<string, SubjectRoadmap>;
  latency_ms: number;
}

export interface PackSummary {
  pack_id: string;
  subject: string;
  title: string;
  source_type: string;
  total_chunks: number;
}

export interface IngestedPackResult extends PackSummary {
  dag_valid: boolean;
  topological_order: number[];
  acts: Array<{
    act_id: string;
    title: string;
    page_citation: number;
    summary: string;
  }>;
  tier0_cached: boolean;
}

export interface SearchChunkHit {
  chunk_id: string;
  page: number;
  heading: string;
  snippet: string;
  score: number;
}

export function getApiBaseUrl(): string {
  if (process.env.NEXT_PUBLIC_API_URL) {
    return process.env.NEXT_PUBLIC_API_URL;
  }
  if (typeof window !== "undefined") {
    return `${window.location.protocol}//${window.location.hostname}:8000`;
  }
  return "http://localhost:8000";
}

export async function fetchHealth(): Promise<HealthStatus> {
  const res = await fetch(`${getApiBaseUrl()}/health`, { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as HealthStatus;
}

export async function fetchRoadmaps(): Promise<RoadmapsResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/knowledge/roadmaps`, { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as RoadmapsResponse;
}

export async function ingestMaterialFile(
  file: File,
  subject: string,
  title?: string
): Promise<IngestedPackResult> {
  const form = new FormData();
  form.append("file", file);
  form.append("subject", subject);
  if (title && title.trim()) {
    form.append("title", title.trim());
  }
  const res = await fetch(`${getApiBaseUrl()}/api/v1/knowledge/materials/ingest`, {
    method: "POST",
    body: form,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
    throw new Error(err.detail || `Upload failed (${res.status})`);
  }
  return (await res.json()) as IngestedPackResult;
}

export async function listMaterials(): Promise<{ count: number; packs: PackSummary[] }> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/knowledge/materials`, { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as { count: number; packs: PackSummary[] };
}

/** Packs a student uploaded are stored with a byo_ source type. Featured (curated) packs are everything else. */
export function isUploadedPack(pack: PackSummary): boolean {
  return pack.source_type.startsWith("byo_");
}

/** Delete one pack by id (uploaded or featured). Throws if the server refuses. */
export async function deleteMaterial(packId: string): Promise<void> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/knowledge/materials/${encodeURIComponent(packId)}`, { method: "DELETE" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}

/** Delete only the student's uploaded packs. Featured (curated) packs are kept. */
export async function clearUploadedMaterials(): Promise<{ deleted_count: number; deleted_pack_ids: string[] }> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/knowledge/materials/uploads`, { method: "DELETE" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as { deleted_count: number; deleted_pack_ids: string[] };
}

export interface MathVerifyResponse {
  is_correct: boolean;
  confidence: number;
  error_type: string | null;
  feedback: string;
  provenance: string;
  help_ladder: {
    level: number;
    max_level: number;
    hint: string;
    answer_leaked: boolean;
  } | null;
}

export interface PythonRunResponse {
  success: boolean;
  stdout: string;
  stderr: string;
  runtime_ms: number;
  provenance: string;
}

export type MathVerifyMode = "equivalence" | "derivative" | "integral" | "vector";

export interface BanditProblemResponse {
  template_id: string;
  name: string;
  prompt: string;
  difficulty: string;
  answer_latex: string;
  verify_mode: MathVerifyMode;
  bkt_mastery: number;
  mastery_summary: {
    student_id: string;
    average_mastery: number;
    templates_tracked: number;
    per_template?: Record<string, number>;
  };
}

export async function verifyMathStepApi(payload: {
  student_latex: string;
  expected_latex: string;
  mode: MathVerifyMode;
  hint_level: number;
}): Promise<MathVerifyResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/sandbox/verify-math`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as MathVerifyResponse;
}

export async function runJailedPythonApi(code: string): Promise<PythonRunResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/sandbox/run-python`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as PythonRunResponse;
}

export async function fetchNextBanditProblemApi(
  studentId = "student-101",
  topic = "all"
): Promise<BanditProblemResponse> {
  const q = new URLSearchParams({ student_id: studentId });
  if (topic && topic !== "all") q.set("topic", topic);
  const res = await fetch(
    `${getApiBaseUrl()}/api/v1/sandbox/bandit/next?${q.toString()}`,
    { cache: "no-store" }
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as BanditProblemResponse;
}

export async function recordBanditAttemptApi(payload: {
  student_id: string;
  template_id: string;
  success: boolean;
}): Promise<{ bkt_mastery: number; mastery_summary: BanditProblemResponse["mastery_summary"] }> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/sandbox/bandit/attempt`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as {
    bkt_mastery: number;
    mastery_summary: BanditProblemResponse["mastery_summary"];
  };
}

export async function synthesizeSpeechApi(
  text: string,
  rate = "+0%",
  voice = "en-IN-NeerjaNeural"
): Promise<{
  mode: string;
  audio_data_url: string | null;
  word_cues: Array<{ word: string; offset_ms: number }>;
}> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/voice/speak`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, rate, voice }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as {
    mode: string;
    audio_data_url: string | null;
    word_cues: Array<{ word: string; offset_ms: number }>;
  };
}

export interface TutorAskResponse {
  answer_title: string;
  explanation: string;
  steps: string[];
  key_formula_latex: string;
  mermaid_diagram: string;
  recommended_canvas: "chalkboard" | "3d" | "math" | "python" | "visual";
  python_starter_code: string;
  practice_prompt: string;
  expected_latex: string;
  verify_mode: MathVerifyMode;
  citations: Array<{ chunk_id: string; page: number; heading: string; snippet: string }>;
}

export async function askTutorApi(payload: {
  question: string;
  persona_slug: string;
  learning_style: string;
  active_pack_id?: string | null;
}): Promise<TutorAskResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/tutor/ask`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as TutorAskResponse;
}

export interface TutorSuggestion {
  text: string;
  subject: string;
  pack_id?: string;
}

export async function fetchSuggestionsApi(): Promise<TutorSuggestion[]> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/tutor/suggestions`, { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as { suggestions: TutorSuggestion[] };
  return data.suggestions;
}

export async function searchMaterialChunks(
  packId: string,
  query: string,
  topK = 4
): Promise<{ pack_id: string; query: string; results: SearchChunkHit[]; latency_ms: number }> {
  const params = new URLSearchParams({ q: query, top_k: String(topK) });
  const res = await fetch(
    `${getApiBaseUrl()}/api/v1/knowledge/materials/${encodeURIComponent(packId)}/search?${params.toString()}`,
    { cache: "no-store" }
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as {
    pack_id: string;
    query: string;
    results: SearchChunkHit[];
    latency_ms: number;
  };
}

// ---------------------------------------------------------------------------
// BKT Warmup / Mastery Recap (60-second forgetting-curve login recap)
// ---------------------------------------------------------------------------

export interface SkillDecayEntry {
  previous_mastery: number;
  current_mastery: number;
  delta: number;
}

export interface WarmupRecap {
  student_id: string;
  elapsed_seconds: number;
  elapsed_hours: number;
  skill_decays: Record<string, SkillDecayEntry>;
  recommended_review_skills: string[];
  warmup_message: string;
}

export async function fetchWarmupRecap(studentId: string): Promise<WarmupRecap> {
  const params = new URLSearchParams({ student_id: studentId });
  const res = await fetch(`${getApiBaseUrl()}/api/v1/memory/warmup?${params.toString()}`, {
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as WarmupRecap;
}


// ---------------------------------------------------------------------------
// Personas, Continuous AI Lectures, Dynamic 3D, Images, FSRS & Mock Interviews
// ---------------------------------------------------------------------------

export interface LineAnnotation {
  line_number: number;
  content: string;
  what_is_what: string;
  highlight_token?: string;
  board_latex?: string;
  spoken_line?: string;
  visual_tag?: string;
  symbol_glossary?: Array<{ symbol: string; meaning: string }>;
}

export interface DoubtResolveResponse {
  acknowledgment: string;
  direct_answer: string;
  clarification_lines: LineAnnotation[];
  concrete_example: string;
  formula_latex: string;
  check_question: string;
  source: string;
}

export interface Scene3DSlider {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  default: number;
}

export interface Scene3DSpec {
  kind: "parametric_surface" | "nodes_links_3d" | "orbital_system" | "gradient_flow";
  title: string;
  formula_latex?: string;
  description?: string;
  expression?: string;
  surface?: "elliptical" | "saddle" | "multimodal";
  nodes?: Array<{
    id: string;
    label: string;
    pos: [number, number, number];
    color: string;
    radius?: number;
    role?: string;
  }>;
  edges?: Array<{ from: string; to: string; color?: string; label?: string }>;
  center?: { label: string; color: string; radius?: number; role?: string };
  bodies?: Array<{
    label: string;
    orbit_radius: number;
    speed: number;
    color: string;
    radius?: number;
    role?: string;
  }>;
  sliders?: Scene3DSlider[];
  legend?: Array<{ term: string; meaning: string }>;
  source?: string;
}

export interface TutorAskResponseV2 extends TutorAskResponse {
  line_by_line?: LineAnnotation[];
  board_svg?: string;
  scene_3d_spec?: Scene3DSpec | null;
  image_prompt?: string;
  generated_image_url?: string;
  source?: string;
}

export interface EducatorPersonaItem {
  slug: string;
  display_name: string;
  tone: string;
  learning_style: string;
  voice: string;
  tagline: string;
  portrait_url?: string;
  avatar_palette?: Record<string, string>;
  is_custom?: boolean;
}

export interface VoiceOption {
  id: string;
  label: string;
}

export async function fetchPersonasApi(): Promise<{
  count: number;
  personas: EducatorPersonaItem[];
  voices: VoiceOption[];
}> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/personas`, { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as {
    count: number;
    personas: EducatorPersonaItem[];
    voices: VoiceOption[];
  };
}

export async function createEducatorPersonaApi(payload: {
  display_name: string;
  tone: string;
  learning_style: string;
  voice: string;
  teaching_instructions: string;
  generate_portrait?: boolean;
}): Promise<{ persona: EducatorPersonaItem }> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/personas`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as { persona: EducatorPersonaItem };
}

export interface CourseAct {
  act_number: number;
  title: string;
  estimated_minutes: number;
  focus_objective: string;
  recommended_canvas: string;
  key_terms: string[];
}

export interface CoursePlanResponse {
  course_id: string;
  topic: string;
  total_estimated_minutes: number;
  persona_slug: string;
  acts: CourseAct[];
  source: string;
}

export interface CourseBeatResponse {
  act_number: number;
  act_title: string;
  estimated_minutes: number;
  narration_script: string;
  line_by_line: LineAnnotation[];
  recommended_canvas: string;
  key_formula_latex: string;
  mermaid_diagram: string;
  board_svg?: string;
  scene_3d_spec?: Scene3DSpec | null;
  python_code_walkthrough: string;
  image_prompt: string;
  checkpoint_question: string;
  expected_answer: string;
  summary_for_next_beat: string;
  source: string;
}

export async function planCourseApi(payload: {
  topic: string;
  goal?: string;
  depth?: "focused" | "comprehensive" | "exhaustive";
  persona_slug?: string;
  learning_style?: string;
  active_pack_id?: string | null;
  completed_titles?: string[];
}): Promise<CoursePlanResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/tutor/course/plan`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as CoursePlanResponse;
}

export async function generateCourseBeatApi(payload: {
  course_id: string;
  topic: string;
  act_number: number;
  total_acts: number;
  act_title: string;
  focus_objective: string;
  persona_slug: string;
  learning_style: string;
  previous_summary?: string;
  interrupt_question?: string;
  active_pack_id?: string | null;
}): Promise<CourseBeatResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/tutor/course/beat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as CourseBeatResponse;
}

export async function compileScene3DApi(prompt: string, context = ""): Promise<Scene3DSpec> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/tutor/scene3d`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt, context }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as Scene3DSpec;
}

export async function resolveDoubtApi(payload: {
  topic: string;
  doubt_question: string;
  step_number?: number | null;
  step_content?: string;
  board_context?: string;
  persona_slug?: string;
  active_pack_id?: string | null;
}): Promise<DoubtResolveResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/tutor/resolve-doubt`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as DoubtResolveResponse;
}

export async function fetchBoardDiagramApi(
  topic: string,
  context = ""
): Promise<{ svg: string; source: string }> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/tutor/board-diagram`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ topic, context }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as { svg: string; source: string };
}

export async function generateVisualImageApi(prompt: string, style?: string): Promise<{
  image_data_url: string;
  model?: string;
  source?: string;
  error?: string;
}> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/tutor/visual-image`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt, ...(style ? { style } : {}) }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as {
    image_data_url: string;
    model?: string;
    source?: string;
    error?: string;
  };
}

export async function generateCustomRoadmapApi(payload: {
  goal: string;
  experience_level?: string;
  node_count?: number;
}): Promise<{ subject: string; roadmap: SubjectRoadmap & { title?: string; source?: string } }> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/knowledge/roadmaps/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as {
    subject: string;
    roadmap: SubjectRoadmap & { title?: string; source?: string };
  };
}

export interface FlashcardItem {
  card_id: string;
  topic: string;
  pack_id?: string | null;
  front: string;
  back: string;
  hint: string;
  formula_latex: string;
  due: string;
  stability: number;
  difficulty: number;
  reps: number;
  next_interval_hours?: number;
  last_rating?: string;
}

export async function generateFlashcardsApi(payload: {
  topic: string;
  pack_id?: string | null;
  count?: number;
}): Promise<{ topic: string; count: number; cards: FlashcardItem[]; source: string }> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/materials-studio/flashcards/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as { topic: string; count: number; cards: FlashcardItem[]; source: string };
}

export async function listFlashcardsApi(topic?: string): Promise<{ count: number; cards: FlashcardItem[] }> {
  const q = topic ? `?topic=${encodeURIComponent(topic)}` : "";
  const res = await fetch(`${getApiBaseUrl()}/api/v1/materials-studio/flashcards${q}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as { count: number; cards: FlashcardItem[] };
}

export async function reviewFlashcardApi(cardId: string, rating: 1 | 2 | 3 | 4): Promise<{ card: FlashcardItem }> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/materials-studio/flashcards/${encodeURIComponent(cardId)}/review`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rating }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as { card: FlashcardItem };
}

export async function compileStudyGuideApi(payload: {
  topic: string;
  pack_id?: string | null;
}): Promise<{
  title: string;
  executive_summary: string;
  glossary: Array<{ term: string; meaning: string }>;
  common_pitfalls: string[];
  self_check_questions: string[];
  source: string;
}> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/materials-studio/study-guide`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as {
    title: string;
    executive_summary: string;
    glossary: Array<{ term: string; meaning: string }>;
    common_pitfalls: string[];
    self_check_questions: string[];
    source: string;
  };
}

export interface HiringPersonaSummary {
  slug: string;
  category: string;
  title: string;
  description: string;
  target_role: string;
  difficulty: string;
  voice: string;
  portrait_url: string;
  is_custom: boolean;
  source_license: string;
}

export async function listHiringPersonasApi(category?: string): Promise<{
  count: number;
  categories: string[];
  personas: HiringPersonaSummary[];
}> {
  const q = category && category !== "all" ? `?category=${encodeURIComponent(category)}` : "";
  const res = await fetch(`${getApiBaseUrl()}/api/v1/interviews/personas${q}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as {
    count: number;
    categories: string[];
    personas: HiringPersonaSummary[];
  };
}

export async function generateEducatorPortraitApi(
  personaSlug: string,
  topic = "",
  forceRefresh = false
): Promise<{
  persona_slug: string;
  portrait_url: string;
  source?: string;
  cached?: boolean;
}> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/personas/portrait`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      persona_slug: personaSlug,
      topic,
      force_refresh: forceRefresh,
    }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as {
    persona_slug: string;
    portrait_url: string;
    source?: string;
    cached?: boolean;
  };
}

export async function generateHiringPortraitApi(
  personaSlug: string,
  visualCue = "",
  forceRefresh = false
): Promise<{
  persona_slug: string;
  portrait_url: string;
  source?: string;
  cached?: boolean;
}> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/interviews/personas/portrait`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      persona_slug: personaSlug,
      visual_cue: visualCue,
      force_refresh: forceRefresh,
    }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as {
    persona_slug: string;
    portrait_url: string;
    source?: string;
    cached?: boolean;
  };
}

export async function createCustomHiringPersonaApi(payload: {
  display_name: string;
  company: string;
  role: string;
  category: string;
  strictness: string;
  job_description: string;
  voice: string;
}): Promise<{ persona: HiringPersonaSummary }> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/interviews/personas/custom`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...payload, generate_portrait: true }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as { persona: HiringPersonaSummary };
}

export async function startInterviewApi(payload: {
  persona_slug: string;
  candidate_level: string;
  focus_topic?: string;
}): Promise<{
  session_id: string;
  persona_slug: string;
  persona_title: string;
  voice: string;
  portrait_url: string;
  phase: number;
  phase_label: string;
  opening_message: string;
  problem_title: string;
  problem_statement: string;
  recommended_workspace: string;
  starter_code: string;
  initial_whiteboard_mermaid: string;
  source: string;
}> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/interviews/start`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as {
    session_id: string;
    persona_slug: string;
    persona_title: string;
    voice: string;
    portrait_url: string;
    phase: number;
    phase_label: string;
    opening_message: string;
    problem_title: string;
    problem_statement: string;
    recommended_workspace: string;
    starter_code: string;
    initial_whiteboard_mermaid: string;
    source: string;
  };
}

export interface ArchitectureNode {
  id: string;
  label: string;
  role: string;
  status: "healthy" | "warning" | "bottleneck";
  latency_ms: number;
  note: string;
}

export interface ArchitectureEdge {
  source: string;
  target: string;
  label: string;
  active: boolean;
}

export interface VisualDirective {
  mode: "none" | "architecture" | "coding" | "scenario_card";
  title: string;
  architecture?: {
    nodes: ArchitectureNode[];
    edges: ArchitectureEdge[];
    highlight_ids: string[];
    probe_question: string;
  };
  coding?: {
    title: string;
    prompt: string;
    starter_code: string;
    test_cases: Array<{ input: string; expected: string; note?: string }>;
    data_structure_hint?: string;
  };
  scenario_card?: {
    title: string;
    summary: string;
    items: Array<{ label: string; value: string; status: string }>;
  };
}

export interface WebRtcConfigStatus {
  configured: boolean;
  key_hint: string;
  replica_id: string;
  persona_id: string;
  verification?: {
    tested: boolean;
    ok?: boolean;
    status_code?: number;
    detail?: string;
  };
}

export async function getWebRtcConfigApi(): Promise<WebRtcConfigStatus> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/interviews/webrtc/config`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as WebRtcConfigStatus;
}

export async function updateWebRtcConfigApi(payload: {
  api_key?: string;
  replica_id?: string;
  persona_id?: string;
  test_connection?: boolean;
}): Promise<WebRtcConfigStatus> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/interviews/webrtc/config`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as WebRtcConfigStatus;
}

export async function startWebRtcInterviewApi(payload: {
  persona_slug: string;
  candidate_level: string;
  focus_topic?: string;
  force_local?: boolean;
}): Promise<{
  session_id: string;
  mode: "tavus_webrtc" | "local_realtime";
  conversation_id: string;
  conversation_url: string;
  ws_url: string;
  fallback_reason: string;
  persona_slug: string;
  persona_title: string;
  target_role: string;
  voice: string;
  portrait_url: string;
  phase: number;
  phase_label: string;
  opening_message: string;
  problem_title: string;
  problem_statement: string;
  visual_directive: VisualDirective;
  starter_code: string;
  source: string;
}> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/interviews/webrtc/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as {
    session_id: string;
    mode: "tavus_webrtc" | "local_realtime";
    conversation_id: string;
    conversation_url: string;
    ws_url: string;
    fallback_reason: string;
    persona_slug: string;
    persona_title: string;
    target_role: string;
    voice: string;
    portrait_url: string;
    phase: number;
    phase_label: string;
    opening_message: string;
    problem_title: string;
    problem_statement: string;
    visual_directive: VisualDirective;
    starter_code: string;
    source: string;
  };
}

export async function endWebRtcInterviewApi(conversationId: string): Promise<{ status: string }> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/interviews/webrtc/end`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ conversation_id: conversationId }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as { status: string };
}

export async function sendInterviewTurnApi(payload: {
  session_id: string;
  message: string;
  code_submission?: string;
  code_output?: string;
  whiteboard_summary?: string;
  request_hint?: boolean;
}): Promise<{
  session_id: string;
  interviewer_reply: string;
  phase: number;
  phase_label: string;
  signal_note: string;
  visual_directive?: VisualDirective;
  voice: string;
  source: string;
}> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/interviews/turn`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as {
    session_id: string;
    interviewer_reply: string;
    phase: number;
    phase_label: string;
    signal_note: string;
    visual_directive?: VisualDirective;
    voice: string;
    source: string;
  };
}

export async function finishInterviewApi(
  sessionId: string,
  deliveryMetrics?: Record<string, unknown>
): Promise<{
  verdict: string;
  overall_score: number;
  pillars: Array<{ name: string; score: number; evidence: string }>;
  strengths: string[];
  communication_coaching?: Array<{ quote: string; issue: string; suggested_rephrase: string }>;
  gaps_to_study: Array<{ topic: string; why: string }>;
  source: string;
}> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/interviews/finish`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ session_id: sessionId, delivery_metrics: deliveryMetrics || {} }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as {
    verdict: string;
    overall_score: number;
    pillars: Array<{ name: string; score: number; evidence: string }>;
    strengths: string[];
    communication_coaching?: Array<{ quote: string; issue: string; suggested_rephrase: string }>;
    gaps_to_study: Array<{ topic: string; why: string }>;
    source: string;
  };
}

export interface SessionRevisionPackData {
  session_id: string;
  turn_epoch: number;
  generated_at: string;
  board: {
    title: string;
    notes: string[];
  };
  concepts: Array<{
    pack_id: string;
    subject: string;
    title: string;
    source_type: string;
  }>;
  mastery: {
    attempts: number;
    correct: number;
    accuracy: number | null;
    avg_mastery_after: number | null;
  };
  integrity: {
    biometric_inference: string;
    emotion_inference: string;
    consent_bound: boolean;
    notes: string;
  };
}

export async function fetchSessionRevisionPackApi(sessionId: string): Promise<SessionRevisionPackData> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/revision/pack/${encodeURIComponent(sessionId)}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as SessionRevisionPackData;
}

