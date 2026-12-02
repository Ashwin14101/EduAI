"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, GraduationCap, LogIn, UserPlus } from "lucide-react";
import { createAccount, logIn } from "@/lib/auth";
import { useAuth } from "@/lib/useAuth";
import { Logo } from "@/components/brand/Logo";

type Mode = "login" | "register";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;

export default function LoginPage() {
  const router = useRouter();
  const { signIn } = useAuth();
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const isRegister = mode === "register";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!EMAIL.test(email.trim())) return setError("Enter a valid email address, like name@school.org.");
    if (isRegister && password.length < 8) return setError("Use at least 8 characters for your password.");
    if (!isRegister && !password) return setError("Enter your password.");
    setBusy(true);
    try {
      const user = isRegister
        ? await createAccount(email.trim(), password, name.trim())
        : await logIn(email.trim(), password);
      signIn(user);
      router.push("/");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not sign you in. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-page">
      <section className="login-brand" aria-hidden="true">
        <div className="login-brand-inner">
          <Logo size={56} />
          <span className="login-badge" style={{ marginTop: 18 }}>
            <GraduationCap size={18} /> EduAI
          </span>
          <h2>Learn anything, one step at a time.</h2>
          <p>
            Your AI teacher writes each step on the board, explains it in plain words, and keeps track of what you have
            mastered.
          </p>
          <ul>
            <li>Write and explain any topic on the board</li>
            <li>Turn your notes into a lesson</li>
            <li>Plan your study before exams</li>
          </ul>
        </div>
      </section>

      <section className="login-panel">
        <div className="login-card">
          <div className="login-tabs" role="tablist" aria-label="Account">
            <button type="button" role="tab" aria-selected={!isRegister} onClick={() => setMode("login")}>
              Log in
            </button>
            <button type="button" role="tab" aria-selected={isRegister} onClick={() => setMode("register")}>
              Create account
            </button>
          </div>

          <h1>{isRegister ? "Create your account" : "Welcome back"}</h1>
          <p className="login-sub">
            {isRegister ? "It takes a minute. Your progress is saved to your account." : "Log in to pick up where you left off."}
          </p>

          <form onSubmit={submit} noValidate>
            {isRegister ? (
              <label className="login-field">
                <span>Your name</span>
                <input
                  type="text"
                  autoComplete="name"
                  value={name}
                  maxLength={80}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="How should your teacher address you?"
                />
              </label>
            ) : null}

            <label className="login-field">
              <span>Email</span>
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@school.org"
                required
              />
            </label>

            <label className="login-field">
              <span>Password</span>
              <span className="login-password">
                <input
                  type={showPassword ? "text" : "password"}
                  autoComplete={isRegister ? "new-password" : "current-password"}
                  value={password}
                  maxLength={128}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={isRegister ? "At least 8 characters" : "Your password"}
                  required
                />
                <button
                  type="button"
                  className="login-eye"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </span>
            </label>

            {error ? (
              <p role="alert" className="login-error">
                {error}
              </p>
            ) : null}

            <button type="submit" className="login-submit" disabled={busy}>
              {isRegister ? <UserPlus size={17} /> : <LogIn size={17} />}
              {busy ? "Please wait…" : isRegister ? "Create account" : "Log in"}
            </button>
          </form>

          <Link href="/" className="login-skip">
            Continue without an account
          </Link>
        </div>
      </section>
    </div>
  );
}
