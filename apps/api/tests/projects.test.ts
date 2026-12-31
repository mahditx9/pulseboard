import { randomUUID } from "node:crypto";
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "../src/app.js";
import { db } from "../src/prisma/db.js";

const tag = randomUUID();
const password = "ProjectTestPassword#2026";
const emails = {
  owner: `pr-owner-${tag}@example.com`,
  member: `pr-member-${tag}@example.com`,
  outsider: `pr-outsider-${tag}@example.com`,
};
type Identity = keyof typeof emails;
const ids: Record<Identity, string> = { owner: "", member: "", outsider: "" };
const tokens: Record<Identity, string> = { owner: "", member: "", outsider: "" };
let workspaceId = "";
let projectId = "";
let taskId = "";
const endpoint = () => `/api/workspaces/${workspaceId}/projects`;
const headers = (who: Identity) => ({ Authorization: `Bearer ${tokens[who]}` });

describe("Project CRUD and RBAC (PostgreSQL integration)", () => {
  beforeAll(async () => {
    await db.connect();
    for (const identity of Object.keys(emails) as Identity[]) {
      const email = emails[identity];
      const registered = await request(app).post("/api/auth/register")
        .send({ name: `Project ${identity}`, email, password });
      expect(registered.status).toBe(201);
      ids[identity] = registered.body.user.id;
      const login = await request(app).post("/api/auth/login").send({ email, password });
      expect(login.status).toBe(200);
      tokens[identity] = login.body.accessToken;
    }
    const ws = await request(app).post("/api/workspaces").set(headers("owner"))
      .send({ name: "Project Test Workspace", slug: `pr-${tag.slice(0, 8)}` });
    expect(ws.status).toBe(201);
    workspaceId = ws.body.workspace.id;
    const joined = await request(app).post(`/api/workspaces/${workspaceId}/members`)
      .set(headers("owner")).send({ email: emails.member, role: "MEMBER" });
    expect(joined.status).toBe(201);
  });

  afterAll(async () => {
    try {
      if (taskId) await db.orm.public.Task.where({ id: taskId }).delete();
      if (projectId) await db.orm.public.Project.where({ id: projectId }).delete();
      if (workspaceId) await db.orm.public.Workspace.where({ id: workspaceId }).delete();
      for (const email of Object.values(emails)) {
        await db.orm.public.User.where({ email }).delete();
      }
    } finally {
      await db.close();
    }
  });

  it("requires authentication and validates input", async () => {
    expect((await request(app).get(endpoint())).status).toBe(401);
    const bad = await request(app).post(endpoint()).set(headers("owner"))
      .send({ name: "X", key: "bad key" });
    expect(bad.status).toBe(400);
  });

  it("hides workspace projects from an outsider", async () => {
    const list = await request(app).get(endpoint()).set(headers("outsider"));
    const create = await request(app).post(endpoint()).set(headers("outsider"))
      .send({ name: "Private", key: "PRI" });
    expect(list.status).toBe(404);
    expect(create.status).toBe(404);
  });

  it("does not allow a MEMBER to create projects", async () => {
    const res = await request(app).post(endpoint()).set(headers("member"))
      .send({ name: "No permissions", key: "NOP" });
    expect(res.status).toBe(403);
  });

  it("creates a project and enforces unique key within its workspace", async () => {
    const created = await request(app).post(endpoint()).set(headers("owner"))
      .send({ name: "Backend API", key: "api", description: "Build the backend" });
    expect(created.status).toBe(201);
    projectId = created.body.project.id;
    expect(created.body.project).toMatchObject({
      key: "API", name: "Backend API", workspaceId, createdById: ids.owner,
    });
    const duplicate = await request(app).post(endpoint()).set(headers("owner"))
      .send({ name: "Second API", key: "API" });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body).toEqual({ error: "PROJECT_KEY_TAKEN" });
  });

  it("lets MEMBER list/read projects but not edit them", async () => {
    const listed = await request(app).get(endpoint()).set(headers("member"));
    expect(listed.status).toBe(200);
    expect(listed.body.projects.map((p: { id: string }) => p.id)).toContain(projectId);
    const detail = await request(app).get(`${endpoint()}/${projectId}`).set(headers("member"));
    expect(detail.status).toBe(200);
    expect(detail.body.project.name).toBe("Backend API");
    const patch = await request(app).patch(`${endpoint()}/${projectId}`)
      .set(headers("member")).send({ name: "Hacked" });
    const del = await request(app).delete(`${endpoint()}/${projectId}`).set(headers("member"));
    expect(patch.status).toBe(403);
    expect(del.status).toBe(403);
  });

  it("rejects cross-workspace and missing project IDs", async () => {
    const missing = randomUUID();
    const notFound = await request(app).get(`${endpoint()}/${missing}`).set(headers("owner"));
    expect(notFound.status).toBe(404);
    const outsider = await request(app).get(`${endpoint()}/${projectId}`).set(headers("outsider"));
    expect(outsider.status).toBe(404);
    const invalid = await request(app).get(`${endpoint()}/not-a-uuid`).set(headers("owner"));
    expect(invalid.status).toBe(400);
  });

  it("lets ADMIN update the project but keeps its key immutable", async () => {
    const promoted = await request(app).patch(`/api/workspaces/${workspaceId}/members/${ids.member}`)
      .set(headers("owner")).send({ role: "ADMIN" });
    expect(promoted.status).toBe(200);
    const updated = await request(app).patch(`${endpoint()}/${projectId}`)
      .set(headers("member")).send({ name: "Backend Platform", description: null });
    expect(updated.status).toBe(200);
    expect(updated.body.project).toMatchObject({ name: "Backend Platform", key: "API", description: null });
    const keyEdit = await request(app).patch(`${endpoint()}/${projectId}`)
      .set(headers("member")).send({ key: "NEW" });
    expect(keyEdit.status).toBe(400);
  });

  it("refuses to delete projects with tasks, then permits deleting empty ones", async () => {
    const task = await db.orm.public.Task.select("id").create({
      projectId, createdById: ids.owner, title: "Keep me safe",
    });
    taskId = task.id;
    const blocked = await request(app).delete(`${endpoint()}/${projectId}`).set(headers("owner"));
    expect(blocked.status).toBe(409);
    expect(blocked.body).toEqual({ error: "PROJECT_HAS_TASKS" });
    await db.orm.public.Task.where({ id: taskId }).delete();
    taskId = "";
    const removed = await request(app).delete(`${endpoint()}/${projectId}`).set(headers("owner"));
    expect(removed.status).toBe(204);
    projectId = "";
  });
});
