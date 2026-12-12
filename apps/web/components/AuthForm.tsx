"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { api } from "@/lib/api";

export default function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      await api(`/auth/${mode}`, { method: "POST", json: Object.fromEntries(form) });
      router.push(mode === "register" ? "/profile?welcome=1" : "/dashboard");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card narrow">
      <h1>{mode === "login" ? "Log in" : "Create an account"}</h1>
      <form onSubmit={onSubmit} className="stack">
        {mode === "register" && (
          <label>
            Name
            <input name="name" required maxLength={60} autoComplete="name" />
          </label>
        )}
        <label>
          UConn email
          <input name="email" type="email" required placeholder="netid@uconn.edu" autoComplete="email" />
        </label>
        <label>
          Password
          <input
            name="password"
            type="password"
            required
            minLength={mode === "register" ? 8 : 1}
            autoComplete={mode === "register" ? "new-password" : "current-password"}
          />
        </label>
        {error && <p className="error">{error}</p>}
        <button disabled={busy}>{busy ? "..." : mode === "login" ? "Log in" : "Sign up"}</button>
      </form>
      <p className="muted small">
        {mode === "login" ? (
          <>
            New here? <Link href="/register">Make an account</Link>
          </>
        ) : (
          <>
            Already have one? <Link href="/login">Log in</Link>
          </>
        )}
      </p>
    </div>
  );
}
