"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth-provider";
import type { AuthUser } from "@/lib/auth-api";

export default function DashboardPage() {
  const router = useRouter();
  const { state, apiFetch, logout, retry } = useAuth();
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    if (state.status === "anonymous") router.replace("/login");
  }, [state.status, router]);

  const loadMe = useCallback(async () => {
    const response = await apiFetch("/api/auth/me");
    if (!response.ok) throw new Error("Could not retrieve your profile");
    const result = (await response.json()) as { user: AuthUser };
    setCurrentUser(result.user);
  }, [apiFetch]);

  useEffect(() => {
    if (state.status !== "authenticated") return;
    let active = true;
    void (async () => {
      try {
        const response = await apiFetch("/api/auth/me");
        if (!response.ok) throw new Error("Profile request failed");
        const data = (await response.json()) as { user: AuthUser };
        if (active) { setCurrentUser(data.user); setError(null); }
      } catch {
        if (active) setError("Unable to load your profile. Please retry.");
      }
    })();
    return () => { active = false; };
  }, [state.status, apiFetch]);

  async function onLogout() {
    setLoggingOut(true);
    try {
      await logout();
      router.replace("/login");
    } catch {
      // In-memory state is cleared even on a network failure.
      setError("Logged out locally, but the server could not confirm logout. Close other active tabs.");
    } finally {
      setLoggingOut(false);
    }
  }

  if (state.status === "loading") {
    return <main className="m-auto p-8 text-zinc-400" role="status">Restoring your session…</main>;
  }
  if (state.status === "error") {
    return <main className="m-auto max-w-md p-8"><h1 className="text-2xl font-semibold">Connection issue</h1><p className="mt-3 text-zinc-400">We couldn’t verify your session.</p><button className="mt-6 rounded-xl bg-cyan-400 px-5 py-3 font-semibold text-zinc-950" onClick={() => void retry()}>Try again</button></main>;
  }
  if (state.status !== "authenticated") return null;

  return (
    <main className="mx-auto w-full max-w-5xl px-6 py-12">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-8">
        <div><Link href="/" className="text-sm font-bold tracking-[0.2em] text-cyan-400">PULSEBOARD</Link><h1 className="mt-3 text-3xl font-semibold">Your workspace</h1></div>
        <button onClick={() => void onLogout()} disabled={loggingOut} className="rounded-xl border border-zinc-700 px-5 py-2.5 text-sm hover:bg-zinc-900 disabled:opacity-50">{loggingOut ? "Signing out…" : "Sign out"}</button>
      </header>
      <section className="mt-10 grid gap-6 md:grid-cols-2">
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-7">
          <span className="text-xs font-semibold uppercase tracking-widest text-cyan-400">Authenticated profile</span>
          <h2 className="mt-4 text-2xl font-semibold">Hello, {currentUser?.name ?? state.user.name}</h2>
          <p className="mt-2 text-zinc-400">{currentUser?.email ?? state.user.email}</p>
          <p className="mt-5 break-all font-mono text-xs text-zinc-500">ID: {currentUser?.id ?? state.user.id}</p>
        </div>
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-7">
          <span className="text-xs font-semibold uppercase tracking-widest text-cyan-400">Coming next</span>
          <h2 className="mt-4 text-2xl font-semibold">Boards & tasks</h2>
          <p className="mt-2 leading-7 text-zinc-400">Workspace creation, Kanban boards and team collaboration will be added in the next modules.</p>
          <button onClick={() => void loadMe().catch(() => setError("Unable to reload your profile."))} className="mt-6 text-sm font-semibold text-cyan-400 hover:underline">Reload my profile →</button>
        </div>
      </section>
      {error && <p role="alert" className="mt-6 text-sm text-amber-300">{error}</p>}
    </main>
  );
}
