"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";

type Workspace = { id: string; name: string; role: "OWNER" | "ADMIN" | "MEMBER" };

export default function ProjectsEntryPage() {
  const { state, apiFetch } = useAuth();
  const router = useRouter();
  const [items, setItems] = useState<Workspace[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (state.status === "anonymous") router.replace("/login");
    if (state.status !== "authenticated") return;
    let active = true;
    void (async () => {
      try {
        const response = await apiFetch("/api/workspaces");
        const body = (await response.json()) as { workspaces?: Workspace[]; error?: string };
        if (!response.ok) throw new Error(body.error ?? "Unable to load workspaces");
        if (active) setItems(body.workspaces ?? []);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Unable to load workspaces");
      } finally {
        if (active) setReady(true);
      }
    })();
    return () => { active = false; };
  }, [state.status, router, apiFetch]);

  if (state.status === "loading") return <main className="p-10" role="status">Restoring your session…</main>;
  if (state.status === "error") return <main className="p-10" role="alert">Connection issue. Reload to retry.</main>;
  if (state.status !== "authenticated") return null;

  return <main className="mx-auto max-w-4xl px-6 py-10 text-zinc-100">
    <Link href="/workspaces" className="text-cyan-400">← Workspaces</Link>
    <h1 className="mt-4 text-3xl font-bold">Projects</h1>
    <p className="mt-2 text-zinc-400">Choose a workspace to manage its projects.</p>
    {error && <p className="mt-6 text-red-300" role="alert">{error}</p>}
    {!ready && <p className="mt-6" role="status">Loading workspaces…</p>}
    {ready && items.length === 0 && <p className="mt-6">No workspaces yet. <Link href="/workspaces" className="text-cyan-400 underline">Create one</Link></p>}
    <ul className="mt-6 grid gap-3 sm:grid-cols-2">{items.map((ws) =>
      <li key={ws.id}><Link href={`/workspaces/${ws.id}/projects`}
        className="block rounded-xl border border-zinc-700 bg-zinc-900 p-5 hover:border-cyan-400">
        <span className="block font-semibold">{ws.name}</span>
        <span className="mt-2 block text-xs text-zinc-400">{ws.role} · Open projects →</span>
      </Link></li>
    )}</ul>
  </main>;
}
