"use client";

import { useState } from "react";

export default function LoginForm({ next }: { next: string }) {
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      if (res.ok) {
        window.location.assign(next);
        return;
      }
      setError((await res.json()).error);
    } catch {
      setError("Couldn't reach the server.");
    }
    setBusy(false);
  }

  return (
    <form onSubmit={signIn} className="mt-6">
      <h1 className="text-xl font-semibold">Sign in</h1>
      <label htmlFor="token" className="mt-4 block text-sm text-slate-400">
        Dashboard token (the DASHBOARD_TOKEN of this install)
      </label>
      <input
        id="token"
        type="password"
        autoComplete="current-password"
        autoFocus
        required
        value={token}
        onChange={(e) => setToken(e.target.value)}
        className="mt-2 w-full rounded-xl border border-slate-700/80 bg-slate-950/80 px-4 py-3 text-sm outline-none transition focus:border-brand-500"
      />
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-400">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy} className="btn-primary mt-5 w-full">
        {busy ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
