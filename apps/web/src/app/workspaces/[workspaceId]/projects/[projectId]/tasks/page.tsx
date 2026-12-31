"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useCallback, useEffect, useState, type FormEvent } from "react";
import { useAuth } from "@/components/auth-provider";

type Status = "TODO" | "IN_PROGRESS" | "IN_REVIEW" | "DONE";
type Priority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";
type Task = {
  id: string; title: string; description: string | null; status: Status;
  priority: Priority; assigneeId: string | null; dueAt: string | null;
  projectId: string; createdById: string;
};
type WorkspaceMember = { userId: string; role: string; user: { id: string; name: string; email: string } };
type Project = { id: string; name: string; key: string };
type Workspace = { id: string; name: string; role: "OWNER" | "ADMIN" | "MEMBER" };

const statuses: Status[] = ["TODO", "IN_PROGRESS", "IN_REVIEW", "DONE"];
const priorities: Priority[] = ["LOW", "MEDIUM", "HIGH", "URGENT"];
const inputClass = "mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 p-3 text-white focus:border-cyan-400 focus:outline-none";
const buttonClass = "rounded-lg bg-cyan-400 px-4 py-2.5 font-semibold text-zinc-950 disabled:opacity-50";

async function readJson<T>(res: Response): Promise<T> {
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const code = body && typeof body === "object" && "error" in body && typeof body.error === "string"
      ? body.error : "REQUEST_FAILED";
    throw new Error(code);
  }
  return body as T;
}
function toUtc(value: string): string | null {
  return value ? new Date(value).toISOString() : null;
}
function toLocal(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function TasksContent() {
  const { workspaceId, projectId } = useParams<{ workspaceId: string; projectId: string }>();
  const router = useRouter();
  const { state, apiFetch } = useAuth();
  const base = `/api/workspaces/${workspaceId}/projects/${projectId}/tasks`;
  const [tasks, setTasks] = useState<Task[]>([]);
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [project, setProject] = useState<Project | null>(null);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [ready, setReady] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [statusFilter, setStatusFilter] = useState<Status | "">("");
  const [priorityFilter, setPriorityFilter] = useState<Priority | "">("");
  const [title, setTitle] = useState("");
  const [selected, setSelected] = useState<Task | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editStatus, setEditStatus] = useState<Status>("TODO");
  const [editPriority, setEditPriority] = useState<Priority>("MEDIUM");
  const [editAssignee, setEditAssignee] = useState("");
  const [editDueAt, setEditDueAt] = useState("");

  const loadTasks = useCallback(async () => {
    const query = new URLSearchParams();
    if (statusFilter) query.set("status", statusFilter);
    if (priorityFilter) query.set("priority", priorityFilter);
    const suffix = query.size ? `?${query.toString()}` : "";
    const data = await readJson<{ tasks: Task[] }>(await apiFetch(base + suffix));
    setTasks(data.tasks);
  }, [apiFetch, base, statusFilter, priorityFilter]);

  useEffect(() => {
    if (state.status === "anonymous") router.replace("/login");
    if (state.status !== "authenticated") return;
    let active = true;
    void (async () => {
      try {
        const [ws, pr, membersResult] = await Promise.all([
          readJson<{ workspace: Workspace }>(await apiFetch(`/api/workspaces/${workspaceId}`)),
          readJson<{ project: Project }>(await apiFetch(`/api/workspaces/${workspaceId}/projects/${projectId}`)),
          readJson<{ members: WorkspaceMember[] }>(await apiFetch(`/api/workspaces/${workspaceId}/members`)),
        ]);
        if (!active) return;
        setWorkspace(ws.workspace);
        setProject(pr.project);
        setMembers(membersResult.members);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Unable to load project");
      } finally {
        if (active) setReady(true);
      }
    })();
    return () => { active = false; };
  }, [state.status, router, apiFetch, workspaceId, projectId]);

  useEffect(() => {
    if (state.status !== "authenticated") return;
    let active = true;
    void (async () => {
      try {
        const query = new URLSearchParams();
        if (statusFilter) query.set("status", statusFilter);
        if (priorityFilter) query.set("priority", priorityFilter);
        const suffix = query.size ? `?${query.toString()}` : "";
        const data = await readJson<{ tasks: Task[] }>(await apiFetch(base + suffix));
        if (active) setTasks(data.tasks);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Unable to load tasks");
      }
    })();
    return () => { active = false; };
  }, [state.status, apiFetch, base, statusFilter, priorityFilter]);

  function choose(task: Task) {
    setSelected(task);
    setEditTitle(task.title);
    setEditDescription(task.description ?? "");
    setEditStatus(task.status);
    setEditPriority(task.priority);
    setEditAssignee(task.assigneeId ?? "");
    setEditDueAt(toLocal(task.dueAt));
    setError(""); setNotice("");
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setPending(true); setError(""); setNotice("");
    try {
      await readJson<{ task: Task }>(await apiFetch(base, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      }));
      setTitle("");
      await loadTasks();
      setNotice("Task created");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to create task"); }
    finally { setPending(false); }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    setPending(true); setError(""); setNotice("");
    try {
      const result = await readJson<{ task: Task }>(await apiFetch(`${base}/${selected.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editTitle, description: editDescription || null,
          status: editStatus, priority: editPriority,
          assigneeId: editAssignee || null, dueAt: toUtc(editDueAt),
        }),
      }));
      setSelected(result.task);
      await loadTasks();
      setNotice("Task updated");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to update task"); }
    finally { setPending(false); }
  }

  async function remove() {
    if (!selected || !window.confirm("Permanently delete this task?")) return;
    setPending(true); setError(""); setNotice("");
    try {
      const response = await apiFetch(`${base}/${selected.id}`, { method: "DELETE" });
      if (!response.ok) await readJson<unknown>(response);
      setSelected(null); await loadTasks(); setNotice("Task deleted");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to delete task"); }
    finally { setPending(false); }
  }

  if (state.status === "loading") return <main className="p-10">Restoring session...</main>;
  if (state.status === "error") return <main className="p-10">Connection issue. Reload to retry.</main>;
  if (state.status !== "authenticated") return null;
  const canDelete = workspace?.role === "OWNER" || workspace?.role === "ADMIN";

  return <main className="mx-auto max-w-6xl px-6 py-10 text-zinc-100">
    <Link href={`/workspaces/${workspaceId}/projects`} className="text-sm text-cyan-400">← Back to projects</Link>
    <h1 className="mt-4 text-3xl font-bold">{project?.name ?? "Project"} · Tasks</h1>
    <p className="mt-2 text-zinc-400">List-based task management. Drag &amp; drop arrives in the Kanban stage.</p>
    {error && <p className="mt-5 rounded-lg border border-red-900 p-3 text-red-300" role="alert">{error}</p>}
    {notice && <p className="mt-5 rounded-lg border border-emerald-900 p-3 text-emerald-300" role="status">{notice}</p>}
    {!ready && <p className="mt-6" role="status">Loading project...</p>}
    <div className="mt-8 grid gap-6 lg:grid-cols-2">
      <div className="space-y-6">
        <form onSubmit={(event) => void create(event)} className="rounded-xl border border-zinc-800 bg-zinc-900 p-5">
          <h2 className="text-lg font-semibold">Create task</h2>
          <label className="mt-4 block text-sm">Title
            <input className={inputClass} required minLength={2} maxLength={200}
              value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Implement API endpoint" />
          </label>
          <button className={`${buttonClass} mt-4`} disabled={pending}>Add task</button>
        </form>
        <section className="rounded-xl border border-zinc-800 bg-zinc-900 p-5">
          <h2 className="text-lg font-semibold">Tasks</h2>
          <p className="mt-1 text-xs text-zinc-400">Up to 100 newest tasks; filters apply on the server.</p>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <label className="text-sm">Status
              <select className={inputClass} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as Status | "")}>
                <option value="">All</option>{statuses.map((status) => <option key={status}>{status}</option>)}
              </select>
            </label>
            <label className="text-sm">Priority
              <select className={inputClass} value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value as Priority | "")}>
                <option value="">All</option>{priorities.map((priority) => <option key={priority}>{priority}</option>)}
              </select>
            </label>
          </div>
          <ul className="mt-5 space-y-2">{tasks.map((task) => <li key={task.id}>
            <button type="button" onClick={() => choose(task)}
              className={`w-full rounded-lg border p-4 text-left hover:border-cyan-400 ${selected?.id === task.id ? "border-cyan-400" : "border-zinc-700"}`}>
              <span className="block font-medium">{task.title}</span>
              <span className="mt-1 block text-xs text-zinc-400">{task.status} · {task.priority}</span>
            </button>
          </li>)}</ul>
          {tasks.length === 0 && <p className="mt-5 text-sm text-zinc-400">No matching tasks.</p>}
        </section>
      </div>
      <section className="rounded-xl border border-zinc-800 bg-zinc-900 p-5">
        {!selected ? <p className="text-zinc-400">Select a task to edit its details.</p> : <>
          <h2 className="text-xl font-semibold">Edit task</h2>
          <form onSubmit={(event) => void save(event)} className="mt-4 space-y-4">
            <label className="block text-sm">Title
              <input required minLength={2} maxLength={200} className={inputClass}
                value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
            </label>
            <label className="block text-sm">Description
              <textarea maxLength={5000} rows={4} className={inputClass}
                value={editDescription} onChange={(e) => setEditDescription(e.target.value)} />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm">Status
                <select className={inputClass} value={editStatus} onChange={(e) => setEditStatus(e.target.value as Status)}>
                  {statuses.map((status) => <option key={status}>{status}</option>)}
                </select>
              </label>
              <label className="block text-sm">Priority
                <select className={inputClass} value={editPriority} onChange={(e) => setEditPriority(e.target.value as Priority)}>
                  {priorities.map((priority) => <option key={priority}>{priority}</option>)}
                </select>
              </label>
            </div>
            <label className="block text-sm">Assignee
              <select className={inputClass} value={editAssignee} onChange={(e) => setEditAssignee(e.target.value)}>
                <option value="">Unassigned</option>
                {members.map((member) => <option key={member.userId} value={member.userId}>
                  {member.user.name} ({member.user.email})
                </option>)}
              </select>
            </label>
            <label className="block text-sm">Due date
              <input className={inputClass} type="datetime-local" value={editDueAt}
                onChange={(e) => setEditDueAt(e.target.value)} />
            </label>
            <div className="flex flex-wrap gap-3">
              <button disabled={pending} className={buttonClass}>Save changes</button>
              {canDelete && <button type="button" disabled={pending} onClick={() => void remove()}
                className="rounded-lg border border-red-800 px-4 py-2 text-red-300 disabled:opacity-50">Delete task</button>}
            </div>
          </form>
        </>}
      </section>
    </div>
  </main>;
}

// useParams reads a dynamic segment; Cache Components in Next.js 16 needs Suspense.
export default function ProjectTasksPage() {
  return <Suspense fallback={<main className="p-10" role="status">Loading tasks...</main>}>
    <TasksContent />
  </Suspense>;
}
