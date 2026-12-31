import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "../src/app.js";
import { db } from "../src/prisma/db.js";

const tag = randomUUID();
const password = "TaskTestPassword#2026";
const emails = {
  owner: `task-owner-${tag}@example.com`,
  member: `task-member-${tag}@example.com`,
  outsider: `task-outsider-${tag}@example.com`,
};
type Role = keyof typeof emails;
const ids: Record<Role, string> = { owner: "", member: "", outsider: "" };
const tokens: Record<Role, string> = { owner: "", member: "", outsider: "" };
let workspaceId = "";
let projectId = "";
let otherProjectId = "";
let taskId = "";
const endpoint = () => `/api/workspaces/${workspaceId}/projects/${projectId}/tasks`;
const auth = (role: Role) => ({ Authorization: `Bearer ${tokens[role]}` });

describe("Task CRUD and workspace isolation (PostgreSQL integration)", () => {
  beforeAll(async () => {
    await db.connect();
    for (const role of Object.keys(emails) as Role[]) {
      const email = emails[role];
      const registered = await request(app).post("/api/auth/register")
        .send({ name: `Task ${role}`, email, password });
      expect(registered.status).toBe(201);
      ids[role] = registered.body.user.id;
      const login = await request(app).post("/api/auth/login").send({ email, password });
      expect(login.status).toBe(200);
      tokens[role] = login.body.accessToken;
    }
    const ws = await request(app).post("/api/workspaces").set(auth("owner"))
      .send({ name: "Task Integration Workspace", slug: `task-${tag.slice(0, 8)}` });
    expect(ws.status).toBe(201);
    workspaceId = ws.body.workspace.id;
    const join = await request(app).post(`/api/workspaces/${workspaceId}/members`)
      .set(auth("owner")).send({ email: emails.member, role: "MEMBER" });
    expect(join.status).toBe(201);
    const project = await request(app).post(`/api/workspaces/${workspaceId}/projects`)
      .set(auth("owner")).send({ name: "Task Test Project", key: "TASK" });
    expect(project.status).toBe(201);
    projectId = project.body.project.id;
    const second = await request(app).post(`/api/workspaces/${workspaceId}/projects`)
      .set(auth("owner")).send({ name: "Other Project", key: "OTHER" });
    expect(second.status).toBe(201);
    otherProjectId = second.body.project.id;
  });

  afterAll(async () => {
    try {
      if (taskId) await db.orm.public.Task.where({ id: taskId }).delete();
      if (projectId) await db.orm.public.Project.where({ id: projectId }).delete();
      if (otherProjectId) await db.orm.public.Project.where({ id: otherProjectId }).delete();
      if (workspaceId) await db.orm.public.Workspace.where({ id: workspaceId }).delete();
      for (const email of Object.values(emails)) await db.orm.public.User.where({ email }).delete();
    } finally {
      await db.close();
    }
  });

  it("rejects anonymous access, invalid UUIDs, invalid task body, and unknown filter keys", async () => {
    expect((await request(app).get(endpoint())).status).toBe(401);
    expect((await request(app).get(endpoint().replace(projectId, "not-a-uuid")).set(auth("owner"))).status).toBe(400);
    expect((await request(app).post(endpoint()).set(auth("owner")).send({ title: "a" })).status).toBe(400);
    expect((await request(app).get(`${endpoint()}?evil=1`).set(auth("owner"))).status).toBe(400);
  });

  it("hides tasks and projects from outsiders", async () => {
    expect((await request(app).get(endpoint()).set(auth("outsider"))).status).toBe(404);
    expect((await request(app).post(endpoint()).set(auth("outsider")).send({ title: "Hacked" })).status).toBe(404);
  });

  it("rejects assigning a task to a user outside the workspace", async () => {
    const result = await request(app).post(endpoint()).set(auth("owner"))
      .send({ title: "Bad assignment", assigneeId: ids.outsider });
    expect(result.status).toBe(400);
    expect(result.body).toEqual({ error: "ASSIGNEE_NOT_WORKSPACE_MEMBER" });
  });

  it("allows a MEMBER to create and list a task assigned to another member", async () => {
    const created = await request(app).post(endpoint()).set(auth("member"))
      .send({ title: "Implement task API", description: "CRUD and RBAC", assigneeId: ids.owner, priority: "HIGH" });
    expect(created.status).toBe(201);
    taskId = created.body.task.id;
    expect(created.body.task).toMatchObject({
      title: "Implement task API", projectId, assigneeId: ids.owner,
      createdById: ids.member, status: "TODO", priority: "HIGH",
    });
    const list = await request(app).get(`${endpoint()}?status=TODO&priority=HIGH`)
      .set(auth("member"));
    expect(list.status).toBe(200);
    expect(list.body.tasks.map((row: { id: string }) => row.id)).toContain(taskId);
    const filtered = await request(app).get(`${endpoint()}?status=DONE`).set(auth("member"));
    expect(filtered.status).toBe(200);
    expect(filtered.body.tasks.map((row: { id: string }) => row.id)).not.toContain(taskId);
  });

  it("prevents cross-project task access", async () => {
    const other = `/api/workspaces/${workspaceId}/projects/${otherProjectId}/tasks/${taskId}`;
    expect((await request(app).get(other).set(auth("owner"))).status).toBe(404);
    expect((await request(app).patch(other).set(auth("owner")).send({ status: "DONE" })).status).toBe(404);
    expect((await request(app).delete(other).set(auth("owner"))).status).toBe(404);
    expect((await request(app).get(`${endpoint()}/${taskId}`).set(auth("outsider"))).status).toBe(404);
  });

  it("updates status, priority, due date and unassigns a task", async () => {
    const dueAt = "2027-01-15T12:30:00.000Z";
    const res = await request(app).patch(`${endpoint()}/${taskId}`).set(auth("member"))
      .send({ status: "IN_PROGRESS", priority: "URGENT", dueAt, assigneeId: null });
    expect(res.status).toBe(200);
    expect(res.body.task).toMatchObject({
      status: "IN_PROGRESS", priority: "URGENT", assigneeId: null,
    });
    expect(new Date(res.body.task.dueAt).toISOString()).toBe(dueAt);
    const emptyPatch = await request(app).patch(`${endpoint()}/${taskId}`)
      .set(auth("owner")).send({});
    expect(emptyPatch.status).toBe(400);
  });

  it("blocks member deletion, permits admin deletion, and leaves project intact", async () => {
    const denied = await request(app).delete(`${endpoint()}/${taskId}`).set(auth("member"));
    expect(denied.status).toBe(403);
    const promoted = await request(app).patch(`/api/workspaces/${workspaceId}/members/${ids.member}`)
      .set(auth("owner")).send({ role: "ADMIN" });
    expect(promoted.status).toBe(200);
    const deleted = await request(app).delete(`${endpoint()}/${taskId}`).set(auth("member"));
    expect(deleted.status).toBe(204);
    taskId = "";
    expect((await request(app).get(endpoint()).set(auth("owner"))).body.tasks).toEqual([]);
    expect((await request(app).get(`/api/workspaces/${workspaceId}/projects/${projectId}`)
      .set(auth("owner"))).status).toBe(200);
  });
});
