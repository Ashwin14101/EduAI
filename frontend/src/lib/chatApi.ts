// Typed client for ask-your-materials chat (/api/v1/chat). Reuses the base URL from api.ts.
import { getApiBaseUrl } from "./api";

export interface ChatMaterial {
  material_id: string;
  title: string;
  subject: string;
  source_type: string;
  total_chunks: number;
}

export interface ChatCitation {
  material_id: string;
  material_title: string;
  chunk_id: string;
  page: number;
  heading: string;
  snippet: string;
  score: number;
}

export type ChatMode = "llm" | "passages" | "no_match";

export interface ChatAnswer {
  answer: string;
  mode: ChatMode;
  no_match: boolean;
  citations: ChatCitation[];
}

async function chatRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/chat${path}`, {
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
  return (await res.json()) as T;
}

export const listChatMaterials = () => chatRequest<{ materials: ChatMaterial[] }>("/materials");

export const askMaterials = (body: { material_ids: string[]; question: string }) =>
  chatRequest<ChatAnswer>("/ask", { method: "POST", body: JSON.stringify(body) });
