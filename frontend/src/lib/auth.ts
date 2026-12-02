/** Accounts on the client: create an account, log in, and keep the session token in this browser. */

import { getApiBaseUrl } from "@/lib/api";

export interface AuthUser {
  id: string;
  email: string;
  display_name: string;
}

interface AuthResponse {
  token: string;
  user: AuthUser;
}

const TOKEN_KEY = "eduai.session";

export function getStoredToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null; // private browsing or blocked storage: simply not signed in
  }
}

function storeToken(token: string | null): void {
  try {
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    // storage unavailable: the session lasts for this page only
  }
}

async function readError(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { detail?: unknown };
    if (typeof body.detail === "string") return body.detail;
  } catch {
    // fall through to the generic message
  }
  return `Something went wrong (HTTP ${res.status}). Please try again.`;
}

async function postAuth(path: string, body: unknown): Promise<AuthResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/auth${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await readError(res));
  const data = (await res.json()) as AuthResponse;
  storeToken(data.token);
  return data;
}

export async function createAccount(email: string, password: string, displayName: string): Promise<AuthUser> {
  const data = await postAuth("/register", { email, password, display_name: displayName });
  return data.user;
}

export async function logIn(email: string, password: string): Promise<AuthUser> {
  const data = await postAuth("/login", { email, password });
  return data.user;
}

/** The signed-in user for the stored token, or null if there is none or it has expired. */
export async function currentUser(): Promise<AuthUser | null> {
  const token = getStoredToken();
  if (!token) return null;
  const res = await fetch(`${getApiBaseUrl()}/api/v1/auth/me`, {
    cache: "no-store",
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    storeToken(null);
    return null;
  }
  return (await res.json()) as AuthUser;
}

export async function logOut(): Promise<void> {
  storeToken(null);
  await fetch(`${getApiBaseUrl()}/api/v1/auth/logout`, { method: "POST" }).catch(() => undefined);
}

/* One shared signed-in state, so the top bar and the sidebar update together after a login or logout. */
interface AuthSnapshot {
  user: AuthUser | null;
  ready: boolean;
}

let snapshot: AuthSnapshot = { user: null, ready: false };
const listeners = new Set<() => void>();

export function getAuthSnapshot(): AuthSnapshot {
  return snapshot;
}

export function setAuthSnapshot(next: AuthSnapshot): void {
  snapshot = next;
  listeners.forEach((listener) => listener());
}

export function subscribeAuth(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
