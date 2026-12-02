"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import {
  AuthUser,
  currentUser,
  getAuthSnapshot,
  logOut,
  setAuthSnapshot,
  subscribeAuth,
} from "@/lib/auth";

/** The signed-in student, if any. `loading` is true until the stored session has been checked. */
export function useAuth() {
  const snapshot = useSyncExternalStore(subscribeAuth, getAuthSnapshot, getAuthSnapshot);

  useEffect(() => {
    if (snapshot.ready) return;
    let cancelled = false;
    currentUser()
      .catch(() => null)
      .then((user) => {
        if (!cancelled) setAuthSnapshot({ user, ready: true });
      });
    return () => {
      cancelled = true;
    };
    // The check runs once; the shared snapshot keeps the answer for every component.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const signIn = useCallback((user: AuthUser) => setAuthSnapshot({ user, ready: true }), []);
  const signOut = useCallback(async () => {
    await logOut();
    setAuthSnapshot({ user: null, ready: true });
  }, []);

  return { user: snapshot.user, loading: !snapshot.ready, signIn, signOut };
}
