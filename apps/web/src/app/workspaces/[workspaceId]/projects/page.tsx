"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  Suspense,
  useCallback,
  useEffect,
  useState,
  type FormEvent,
} from "react";
import { useAuth } from "@/components/auth-provider";

type Role = "OWNER" | "ADMIN" | "MEMBER";
type Project = {
  id: string;
  workspaceId: string;
  name: string;
  key: string;
  description: string | null;
  createdById: string;
  createdAt: string;
};
type Workspace = { id: string; name: string; role: Role };

const inputClass = "mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-white focus:border-cyan-400 focus:outline-none";
const buttonClass = "rounded-lg bg-cyan-400 px-4 py-2.5 font-semibold text-zinc-950 disabled:opacity-50";

function suggestedKey(name: string): string {
  const parts = name.toUpperCase().match(/[A-Z0-9]+/g) ?? [];
  const candidate = parts.length > 1 ? parts.map((p) => p[0]).join("") : (parts[0] ?? "");
  return /^[A-Z]/.test(candidate) ? candidate.slice(0, 10) : "";
}
async function jsonOrThrow<T>(response: Response): Promise<T> {
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const code = body && typeof body === "object" && "error" in body && typeof body.error === "string"
      ? body.error : "REQUEST_FAILED";
    throw new Error(code);
  }
  return body as T;
}

function WorkspaceProjectsContent() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  const router = useRouter();
  const { state, apiFetch } = useAuth();
  const base = `/api/workspaces/${workspaceId}/projects`;
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [ready, setReady] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [key, setKey] = useState("");
  const [description, setDescription] = useState("");
  const [selected, setSelected] = useState<Project | null>(null);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");

  const loadProjects = useCallback(async () => {
    const result = await jsonOrThrow<{ projects: Project[] }>(await apiFetch(base));
    setProjects(result.projects);
  }, [apiFetch, base]);

  useEffect(() => {
    if (state.status === "anonymous") router.replace("/login");
    if (state.status !== "authenticated") return;
    let active = true;
    void (async () => {
      try {
        const [wsRes, projectsRes] = await Promise.all([
          apiFetch(`/api/workspaces/${workspaceId}`), apiFetch(base),
        ]);
        const ws = await jsonOrThrow<{ workspace: Workspace }>(wsRes);
        const ps = await jsonOrThrow<{ projects: Project[] }>(projectsRes);
        if (active) { setWorkspace(ws.workspace); setProjects(ps.projects); }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Unable to load projects");
      } finally {
        if (active) setReady(true);
      }
    })();
    return () => { active = false; };
  }, [state.status, router, workspaceId, apiFetch, base]);

  const canManage = workspace?.role === "OWNER" || workspace?.role === "ADMIN";

  async function createProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true); setError(null); setNotice(null);
    try {
      const result = await jsonOrThrow<{ project: Project }>(await apiFetch(base, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, key, description }),
      }));
      await loadProjects();
      setName(""); setKey(""); setDescription("");
      setNotice(`Created ${result.project.name}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to create project");
    } finally { setPending(false); }
  }

  function selectProject(project: Project) {
    setSelected(project);
    setEditName(project.name);
    setEditDescription(project.description ?? "");
    setError(null); setNotice(null);
  }

  async function saveProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    setPending(true); setError(null); setNotice(null);
    try {
      const result = await jsonOrThrow<{ project: Project }>(await apiFetch(`${base}/${selected.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: editName, description: editDescription || null }),
      }));
      setSelected(result.project);
      await loadProjects();
      setNotice("Project updated");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to update project");
    } finally { setPending(false); }
  }

  async function deleteProject() {
    if (!selected || !window.confirm(`Delete empty project ${selected.key}?`)) return;
    setPending(true); setError(null); setNotice(null);
    try {
      const response = await apiFetch(`${base}/${selected.id}`, { method: "DELETE" });
      if (!response.ok) await jsonOrThrow<unknown>(response);
      setSelected(null);
      await loadProjects();
      setNotice("Empty project deleted");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to delete project");
    } finally { setPending(false); }
  }

  if (state.status === "loading") return <main className="p-10" role="status">Restoring your session…</main>;
  if (state.status === "error") return <main className="p-10" role="alert">Connection issue. Reload to retry.</main>;
  if (state.status !== "authenticated") return null;

  return <main className="mx-auto max-w-6xl px-6 py-10 text-zinc-100">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-6">
      <div>
        <Link href="/projects" className="text-sm text-cyan-400">← All workspaces</Link>
        <h1 className="mt-3 text-3xl font-bold">{workspace?.name ?? "Workspace"} · Projects</h1>
        <p className="mt-2 text-sm text-zinc-400">Create and manage projects inside your workspace.</p>
      </div>
      {workspace && <span className="rounded-full border border-zinc-700 px-3 py-2 text-xs">Your role: {workspace.role}</span>}
    </div>
    {error && <p role="alert" className="mt-6 rounded-lg border border-red-800 p-4 text-red-300">{error}</p>}
    {notice && <p role="status" className="mt-6 rounded-lg border border-emerald-800 p-4 text-emerald-300">{notice}</p>}
    {!ready && <p className="mt-6" role="status">Loading projects…</p>}
    {ready && workspace && <div className="mt-8 grid gap-7 lg:grid-cols-2">
      <div className="space-y-6">
        {canManage && <form onSubmit={(event) => void createProject(event)} className="rounded-xl border border-zinc-800 bg-zinc-900 p-5">
          <h2 className="text-xl font-semibold">New project</h2>
          <label className="mt-5 block text-sm">Name
            <input required minLength={2} maxLength={100} className={inputClass} value={name}
              onChange={(event) => { const value = event.target.value; setName(value); setKey(suggestedKey(value)); }} placeholder="Backend Platform" />
          </label>
          <label className="mt-4 block text-sm">Project key (2–10 letters or digits, start with a letter)
            <input required minLength={2} maxLength={10} pattern="[A-Z][A-Z0-9]{1,9}" className={inputClass} value={key}
              onChange={(event) => setKey(event.target.value.toUpperCase())} placeholder="API" />
          </label>
          <label className="mt-4 block text-sm">Description (optional)
            <textarea maxLength={2000} rows={3} className={inputClass} value={description}
              onChange={(event) => setDescription(event.target.value)} />
          </label>
          <button disabled={pending} className={`${buttonClass} mt-5`}>Create project</button>
        </form>}
        <section className="rounded-xl border border-zinc-800 bg-zinc-900 p-5">
          <h2 className="text-xl font-semibold">Workspace projects</h2>
          <p className="mt-1 text-xs text-zinc-400">Showing up to 100 recent projects.</p>
          {projects.length === 0 && <p className="mt-4 text-zinc-400">No projects yet.</p>}
          <ul className="mt-4 space-y-2">{projects.map((project) => <li key={project.id}>
            <button type="button" onClick={() => selectProject(project)}
              className={`w-full rounded-lg border p-4 text-left hover:border-cyan-400 ${selected?.id === project.id ? "border-cyan-400" : "border-zinc-700"}`}>
              <span className="block font-medium">{project.name}</span>
              <span className="mt-1 block text-xs text-zinc-400">{project.key}</span>
            </button>
          </li>)}</ul>
        </section>
      </div>
      <section className="rounded-xl border border-zinc-800 bg-zinc-900 p-5">
        {!selected ? <p className="text-zinc-400">Select a project to view its details.</p> : <>
          <h2 className="text-xl font-semibold">{selected.key} · Details</h2>
          {canManage ? <form onSubmit={(event) => void saveProject(event)} className="mt-5">
            <label className="block text-sm">Name
              <input className={inputClass} required minLength={2} maxLength={100} value={editName} onChange={(e) => setEditName(e.target.value)} />
            </label>
            <label className="mt-4 block text-sm">Description
              <textarea className={inputClass} maxLength={2000} rows={4} value={editDescription} onChange={(e) => setEditDescription(e.target.value)} />
            </label>
            <div className="mt-5 flex flex-wrap gap-3">
              <button disabled={pending} className={buttonClass}>Save changes</button>
              <button type="button" disabled={pending} onClick={() => void deleteProject()}
                className="rounded-lg border border-red-900 px-4 py-2.5 text-red-300 disabled:opacity-50">Delete empty project</button>
            </div>
            <p className="mt-4 text-xs text-zinc-400">Projects containing tasks cannot be deleted. Project keys cannot be changed.</p>
          </form> : <div className="mt-5 text-sm">
            <p className="font-medium">{selected.name}</p>
            <p className="mt-2 text-zinc-400">{selected.description || "No description"}</p>
            <p className="mt-4 text-zinc-500">Read-only access</p>
          </div>}
        </>}
      </section>
    </div>}
  </main>;
}
export default function WorkspaceProjectsPage() {
  return (
    <Suspense
      fallback={
        <main className="p-8">
          <p role="status">Loading projects...</p>
        </main>
      }
    >
      <WorkspaceProjectsContent />
    </Suspense>
  );
}