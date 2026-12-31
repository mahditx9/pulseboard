"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";

type Workspace = { id: string; name: string };
type Project = { id: string; name: string; key: string };

async function readJson<T>(response: Response): Promise<T> {
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error("Cannot load projects");
  return body as T;
}

export default function TasksIndex() {
  const { state, apiFetch } = useAuth();
  const router = useRouter();
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [workspaceId, setWorkspaceId] = useState("");
  const [projects, setProjects] = useState<Project[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    if (state.status === "anonymous") router.replace("/login");
    if (state.status !== "authenticated") return;
    let active = true;
    void (async () => {
      try {
        const data = await readJson<{ workspaces: Workspace[] }>(await apiFetch("/api/workspaces"));
        if (active) setWorkspaces(data.workspaces);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Unable to load workspaces");
      }
    })();
    return () => { active = false; };
  }, [state.status, router, apiFetch]);

  useEffect(() => {
    if (!workspaceId || state.status !== "authenticated") return;
    let active = true;
    void (async () => {
      try {
        const data = await readJson<{ projects: Project[] }>(
          await apiFetch(`/api/workspaces/${workspaceId}/projects`),
        );
        if (active) setProjects(data.projects);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Unable to load projects");
      }
    })();
    return () => { active = false; };
  }, [state.status, workspaceId, apiFetch]);

  if (state.status === "loading") return <main className="p-10">Restoring session...</main>;
  if (state.status === "error") return <main className="p-10">Connection error. Reload to retry.</main>;
  if (state.status !== "authenticated") return null;

  return <main className="mx-auto max-w-3xl px-6 py-10 text-zinc-100">
    <Link href="/dashboard" className="text-cyan-400">← Dashboard</Link>
    <h1 className="mt-5 text-3xl font-bold">Project tasks</h1>
    <p className="mt-3 text-zinc-400">Choose a workspace and project to manage its tasks.</p>
    {error && <p role="alert" className="mt-6 text-red-300">{error}</p>}
    <label className="mt-8 block text-sm">Workspace
      <select className="mt-2 w-full rounded-lg border border-zinc-700 bg-zinc-950 p-3"
        value={workspaceId} onChange={(event) => { setWorkspaceId(event.target.value); setProjects([]); setError(""); }}>
        <option value="">Choose a workspace</option>
        {workspaces.map((ws) => <option key={ws.id} value={ws.id}>{ws.name}</option>)}
      </select>
    </label>
    {workspaceId && <div className="mt-8 space-y-3">
      <h2 className="text-xl font-semibold">Projects</h2>
      {projects.map((project) => <Link key={project.id}
        className="block rounded-xl border border-zinc-800 bg-zinc-900 p-5 hover:border-cyan-400"
        href={`/workspaces/${workspaceId}/projects/${project.id}/tasks`}>
        <span className="font-medium">{project.name}</span>
        <span className="ml-3 text-xs text-zinc-400">{project.key}</span>
      </Link>)}
      {projects.length === 0 && <p className="text-zinc-500">No projects found in this workspace.</p>}
    </div>}
  </main>;
}
