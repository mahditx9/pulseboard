"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth-provider";

type Role = "OWNER" | "ADMIN" | "MEMBER";
type Workspace = {
  id: string;
  name: string;
  slug: string;
  ownerId: string;
  role: Role;
  createdAt: string;
};
type Member = { userId: string; role: Role; user: { id: string; name: string; email: string } };

function slugify(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);
}

async function jsonOrThrow<T>(response: Response): Promise<T> {
  const body: unknown = await response.json().catch(() => ({}));
  if (!response.ok) {
    const code = body && typeof body === "object" && "error" in body ? String(body.error) : "REQUEST_FAILED";
    throw new Error(code);
  }
  return body as T;
}

const fieldClass = "mt-2 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-4 py-3 text-white outline-none focus:border-cyan-400";
const buttonClass = "rounded-lg bg-cyan-400 px-4 py-2.5 font-semibold text-zinc-950 disabled:opacity-50";

export default function WorkspacesPage() {
  const router = useRouter();
  const { state, apiFetch } = useAuth();
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [selected, setSelected] = useState<Workspace | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [memberEmail, setMemberEmail] = useState("");
  const [memberRole, setMemberRole] = useState<"MEMBER" | "ADMIN">("MEMBER");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (state.status === "anonymous") router.replace("/login");
  }, [state.status, router]);

  const loadWorkspaces = useCallback(async () => {
    const result = await jsonOrThrow<{ workspaces: Workspace[] }>(await apiFetch("/api/workspaces"));
    setWorkspaces(result.workspaces);
  }, [apiFetch]);

  const loadMembers = useCallback(async (workspaceId: string) => {
    const result = await jsonOrThrow<{ members: Member[] }>(await apiFetch(`/api/workspaces/${workspaceId}/members`));
    setMembers(result.members);
  }, [apiFetch]);

  useEffect(() => {
    if (state.status !== "authenticated") return;
    let active = true;
    void (async () => {
      try {
        const result = await jsonOrThrow<{ workspaces: Workspace[] }>(await apiFetch("/api/workspaces"));
        if (active) { setWorkspaces(result.workspaces); setReady(true); }
      } catch (e) {
        if (active) { setError(e instanceof Error ? e.message : "Unable to load workspaces"); setReady(true); }
      }
    })();
    return () => { active = false; };
  }, [state.status, apiFetch]);

  async function createWorkspace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true); setError(null);
    try {
      const created = await jsonOrThrow<{ workspace: Workspace }>(await apiFetch("/api/workspaces", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, slug }),
      }));
      await loadWorkspaces();
      setSelected(created.workspace);
      await loadMembers(created.workspace.id);
      setName(""); setSlug("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create workspace");
    } finally { setPending(false); }
  }

  async function selectWorkspace(workspace: Workspace) {
    setSelected(workspace); setError(null); setMembers([]);
    try { await loadMembers(workspace.id); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not load members"); }
  }

  async function addMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    setPending(true); setError(null);
    try {
      await jsonOrThrow(await apiFetch(`/api/workspaces/${selected.id}/members`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: memberEmail, role: memberRole }),
      }));
      setMemberEmail("");
      await loadMembers(selected.id);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to add member"); }
    finally { setPending(false); }
  }

  async function changeRole(userId: string, role: "MEMBER" | "ADMIN") {
    if (!selected) return;
    setPending(true); setError(null);
    try {
      await jsonOrThrow(await apiFetch(`/api/workspaces/${selected.id}/members/${userId}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role }),
      }));
      await loadMembers(selected.id);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to update role"); }
    finally { setPending(false); }
  }

  async function removeMember(userId: string) {
    if (!selected || !window.confirm("Remove this member from the workspace?")) return;
    setPending(true); setError(null);
    try {
      const res = await apiFetch(`/api/workspaces/${selected.id}/members/${userId}`, { method: "DELETE" });
      if (!res.ok) await jsonOrThrow(res);
      await loadMembers(selected.id);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to remove member"); }
    finally { setPending(false); }
  }

  if (state.status === "loading") return <main className="p-10" role="status">Restoring your session…</main>;
  if (state.status === "error") return <main className="p-10" role="alert">Connection issue. Reload to retry.</main>;
  if (state.status !== "authenticated") return null;

  return (
    <main className="mx-auto max-w-6xl px-6 py-10 text-zinc-100">
      <div className="flex items-start justify-between gap-4 border-b border-zinc-800 pb-6">
        <div><Link href="/dashboard" className="text-sm text-cyan-400">← Dashboard</Link>
          <h1 className="mt-3 text-3xl font-bold">Workspaces</h1>
          <p className="mt-2 text-sm text-zinc-400">Create workspaces and manage access for registered members.</p>
        </div>
        <span className="rounded-full border border-zinc-700 px-3 py-2 text-xs">{state.user.email}</span>
      </div>
      {error && <p role="alert" className="my-5 rounded-lg border border-red-800 bg-red-950/30 p-4 text-sm text-red-300">{error}</p>}
      <div className="mt-8 grid gap-7 lg:grid-cols-[2fr_3fr]">
        <div className="space-y-6">
          <form onSubmit={(e) => void createWorkspace(e)} className="rounded-xl border border-zinc-800 bg-zinc-900 p-5">
            <h2 className="text-lg font-semibold">New workspace</h2>
            <label className="mt-4 block text-sm">Name
              <input required minLength={2} maxLength={80} value={name} onChange={(e) => {
                const value = e.target.value; setName(value); setSlug(slugify(value));
              }} className={fieldClass} placeholder="Engineering" />
            </label>
            <label className="mt-4 block text-sm">Slug
              <input required minLength={3} maxLength={48} value={slug} onChange={(e) => setSlug(e.target.value)}
                className={fieldClass} placeholder="engineering" />
            </label>
            <button className={`${buttonClass} mt-5`} disabled={pending}>Create workspace</button>
          </form>
          <section className="rounded-xl border border-zinc-800 bg-zinc-900 p-5">
            <h2 className="mb-4 text-lg font-semibold">Your workspaces</h2>
            {!ready && <p role="status">Loading…</p>}
            {ready && workspaces.length === 0 && <p className="text-sm text-zinc-400">No workspaces yet.</p>}
            <ul className="space-y-2">{workspaces.map((ws) => <li key={ws.id}>
              <button className={`w-full rounded-lg border p-3 text-left ${selected?.id === ws.id ? "border-cyan-400" : "border-zinc-700"}`}
                onClick={() => void selectWorkspace(ws)} type="button">
                <span className="block font-semibold">{ws.name}</span>
                <span className="text-xs text-zinc-400">{ws.slug} · {ws.role}</span>
              </button>
            </li>)}</ul>
          </section>
        </div>
        <section className="rounded-xl border border-zinc-800 bg-zinc-900 p-6">
          {!selected ? <p className="text-zinc-400">Select or create a workspace to manage members.</p> : <>
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-xl font-semibold">{selected.name} · Members</h2>
              <span className="text-xs text-cyan-400">Your role: {selected.role}</span>
            </div>
            {selected.role !== "MEMBER" && <form onSubmit={(e) => void addMember(e)} className="mt-6 flex flex-wrap items-end gap-3 border-b border-zinc-800 pb-6">
              <label className="min-w-56 flex-1 text-sm">Registered user&apos;s email
                <input type="email" required value={memberEmail} onChange={(e) => setMemberEmail(e.target.value)}
                  className={fieldClass} placeholder="teammate@example.com" />
              </label>
              <label className="text-sm">Role
                <select value={memberRole} onChange={(e) => setMemberRole(e.target.value as "MEMBER" | "ADMIN")}
                  className={fieldClass}>
                  <option value="MEMBER">Member</option>
                  {selected.role === "OWNER" && <option value="ADMIN">Admin</option>}
                </select>
              </label>
              <button className={buttonClass} disabled={pending}>Add</button>
            </form>}
            <ul className="mt-5 space-y-3">{members.map((member) => <li key={member.userId}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-800 p-3">
              <div><p className="font-medium">{member.user.name}</p><p className="text-xs text-zinc-400">{member.user.email} · {member.role}</p></div>
              <div className="flex items-center gap-2">
                {selected.role === "OWNER" && member.role !== "OWNER" && <select aria-label={`Role for ${member.user.email}`}
                  value={member.role} disabled={pending} onChange={(e) => void changeRole(member.userId, e.target.value as "MEMBER" | "ADMIN")}
                  className="rounded border border-zinc-700 bg-zinc-950 p-2 text-xs">
                    <option value="MEMBER">Member</option><option value="ADMIN">Admin</option>
                </select>}
                {selected.role !== "MEMBER" && member.role !== "OWNER" && member.userId !== state.user.id &&
                  (selected.role === "OWNER" || member.role === "MEMBER") &&
                  <button type="button" className="rounded border border-red-900 px-3 py-2 text-xs text-red-300 disabled:opacity-50"
                    disabled={pending} onClick={() => void removeMember(member.userId)}>Remove</button>}
              </div>
            </li>)}</ul>
          </>}
        </section>
      </div>
    </main>
  );
}
