// Typed client for the personal mentor API (/api/v1/mentor). Reuses the base URL from api.ts.
import { getApiBaseUrl } from "./api";

export interface MentorProfile {
  student_id: string;
  display_name: string;
  daily_minutes: number;
}

export interface PlanFocus {
  skill_id: string;
  name: string;
  minutes: number;
}

export interface PlanDay {
  date: string;
  total_minutes: number;
  focus: PlanFocus[];
}

export interface MentorPlan {
  exam: { subject: string; exam_date: string; days_left: number } | null;
  daily_minutes?: number;
  days: PlanDay[];
  message: string;
}

export interface StreakDay {
  date: string;
  studied: boolean;
}

export interface StreakInfo {
  current_streak: number;
  longest_streak: number;
  studied_today: boolean;
  total_study_days: number;
  last_30_days: StreakDay[];
}

export interface MentorGoal {
  id: number;
  title: string;
  unit: string;
  target: number;
  progress: number;
  percent: number;
  completed: boolean;
  created_at: string | null;
  completed_at: string | null;
}

export interface MentorReflection {
  id: number;
  week_start: string;
  understanding: number;
  workload: number;
  confidence: number;
  note: string;
  advice: string;
  created_at: string | null;
}

export interface ReflectionResult {
  reflection: MentorReflection;
  daily_minutes_before: number;
  daily_minutes_after: number;
  advice: string;
}

export interface MentorDataExport {
  student_id: string;
  exported_at: string;
  profile: { display_name: string; daily_minutes: number };
  exam_plan: { subject: string; exam_date: string } | null;
  study_days: string[];
  goals: MentorGoal[];
  reflections: MentorReflection[];
  skill_mastery: Record<string, number>;
}

async function mentorRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/mentor${path}`, {
    cache: "no-store",
    ...init,
    headers: { "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  if (!res.ok) {
    let detail = `Request failed (HTTP ${res.status})`;
    try {
      const body = (await res.json()) as { detail?: unknown };
      if (typeof body.detail === "string") detail = body.detail;
    } catch {
      // Keep the generic message when the body is not JSON.
    }
    throw new Error(detail);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

const json = (body: unknown): RequestInit => ({ method: "POST", body: JSON.stringify(body) });

export const getMentorProfile = () => mentorRequest<MentorProfile>("/profile");
export const saveMentorProfile = (body: { display_name: string; daily_minutes: number }) =>
  mentorRequest<MentorProfile>("/profile", { ...json(body), method: "PUT" });

export const getMentorPlan = () => mentorRequest<MentorPlan>("/plan");
export const saveMentorPlan = (body: { subject: string; exam_date: string }) =>
  mentorRequest<MentorPlan>("/plan", { ...json(body), method: "PUT" });
export const clearMentorPlan = () => mentorRequest<void>("/plan", { method: "DELETE" });

export const getStreak = () => mentorRequest<StreakInfo>("/streak");
export const checkInToday = () => mentorRequest<StreakInfo>("/streak/check-in", { method: "POST" });

export const listGoals = () => mentorRequest<{ goals: MentorGoal[]; completed: number }>("/goals");
export const createGoal = (body: { title: string; unit: string; target: number }) =>
  mentorRequest<MentorGoal>("/goals", json(body));
export const setGoalProgress = (id: number, progress: number) =>
  mentorRequest<MentorGoal>(`/goals/${id}`, { ...json({ progress }), method: "PATCH" });
export const deleteGoal = (id: number) => mentorRequest<void>(`/goals/${id}`, { method: "DELETE" });

export const listReflections = () => mentorRequest<{ reflections: MentorReflection[] }>("/reflections");
export const submitReflection = (body: {
  understanding: number;
  workload: number;
  confidence: number;
  note: string;
}) => mentorRequest<ReflectionResult>("/reflections", json(body));

export const getMyData = () => mentorRequest<MentorDataExport>("/data");
export const deleteMyData = () =>
  mentorRequest<{ deleted_rows: Record<string, number> }>("/data", { method: "DELETE" });
