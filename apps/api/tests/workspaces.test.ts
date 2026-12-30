import { randomUUID } from "node:crypto";
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "../src/app.js";
import { db } from "../src/prisma/db.js";

const tag = randomUUID();
const password = "WorkspaceTestPassword#2026";
const identities = {
  owner: `ws-owner-${tag}@example.com`,
  member: `ws-member-${tag}@example.com`,
  outsider: `ws-outsider-${tag}@example.com`,
};
const tokens: Record<keyof typeof identities, string> = { owner: "", member: "", outsider: "" };
const ids: Record<keyof typeof identities, string> = { owner: "", member: "", outsider: "" };
let workspaceId = "";
let otherWorkspaceId = "";

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const url = () => `/api/workspaces/${workspaceId}`;

describe("Workspaces API (PostgreSQL integration)", () => {
  beforeAll(async () => {
    await db.connect();
    for (const identity of Object.keys(identities) as (keyof typeof identities)[]) {
      const email = identities[identity];
      const registered = await request(app).post("/api/auth/register")
        .send({ name: `Test ${identity}`, email, password });
      expect(registered.status).toBe(201);
      ids[identity] = registered.body.user.id;
      const loggedIn = await request(app).post("/api/auth/login")
        .send({ email, password });
      expect(loggedIn.status).toBe(200);
      tokens[identity] = loggedIn.body.accessToken;
    }
  });

  afterAll(async () => {
    try {
      for (const id of [workspaceId, otherWorkspaceId]) {
        if (id) await db.orm.public.Workspace.where({ id }).delete();
      }
      for (const email of Object.values(identities)) {
        await db.orm.public.User.where({ email }).delete();
      }
    } finally {
      await db.close();
    }
  });

  it("denies requests without a signed JWT", async () => {
    const res = await request(app).get("/api/workspaces");
    expect(res.status).toBe(401);
  });

  it("validates workspace creation input", async () => {
    const res = await request(app).post("/api/workspaces")
      .set(auth(tokens.owner)).send({ name: "x", slug: "INVALID SPACE" });
    expect(res.status).toBe(400);
  });

  it("creates a workspace with its creator as OWNER", async () => {
    const res = await request(app).post("/api/workspaces")
      .set(auth(tokens.owner))
      .send({ name: "Engineering", slug: "engineering" });
    expect(res.status).toBe(201);
    workspaceId = res.body.workspace.id;
    expect(res.body.workspace).toMatchObject({
      name: "Engineering", slug: "engineering", role: "OWNER", ownerId: ids.owner,
    });
    const members = await request(app).get(`${url()}/members`).set(auth(tokens.owner));
    expect(members.status).toBe(200);
    expect(members.body.members).toHaveLength(1);
    expect(members.body.members[0]).toMatchObject({
      userId: ids.owner, role: "OWNER", user: { email: identities.owner },
    });
    expect(JSON.stringify(members.body)).not.toContain("passwordHash");
  });

  it("rejects a duplicate slug for the same owner", async () => {
    const res = await request(app).post("/api/workspaces")
      .set(auth(tokens.owner))
      .send({ name: "Engineering 2", slug: "engineering" });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "WORKSPACE_SLUG_TAKEN" });
  });

  it("only lists the actor's own workspaces", async () => {
    const created = await request(app).post("/api/workspaces")
      .set(auth(tokens.outsider))
      .send({ name: "Private", slug: "private" });
    expect(created.status).toBe(201);
    otherWorkspaceId = created.body.workspace.id;
    const a = await request(app).get("/api/workspaces").set(auth(tokens.owner));
    const b = await request(app).get("/api/workspaces").set(auth(tokens.outsider));
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(a.body.workspaces.map((w: { id: string }) => w.id)).toContain(workspaceId);
    expect(a.body.workspaces.map((w: { id: string }) => w.id)).not.toContain(otherWorkspaceId);
    expect(b.body.workspaces.map((w: { id: string }) => w.id)).toContain(otherWorkspaceId);
    expect(b.body.workspaces.map((w: { id: string }) => w.id)).not.toContain(workspaceId);
  });

  it("hides inaccessible workspace details and memberships", async () => {
    const detail = await request(app).get(url()).set(auth(tokens.outsider));
    const members = await request(app).get(`${url()}/members`).set(auth(tokens.outsider));
    const add = await request(app).post(`${url()}/members`).set(auth(tokens.outsider))
      .send({ email: identities.outsider, role: "MEMBER" });
    expect([detail.status, members.status, add.status]).toEqual([404, 404, 404]);
  });

  it("allows OWNER to add an existing user, not assign OWNER", async () => {
    const bad = await request(app).post(`${url()}/members`).set(auth(tokens.owner))
      .send({ email: identities.member, role: "OWNER" });
    expect(bad.status).toBe(400);
    const added = await request(app).post(`${url()}/members`).set(auth(tokens.owner))
      .send({ email: identities.member, role: "MEMBER" });
    expect(added.status).toBe(201);
    expect(added.body.member).toMatchObject({ userId: ids.member, role: "MEMBER" });
    const duplicate = await request(app).post(`${url()}/members`).set(auth(tokens.owner))
      .send({ email: identities.member });
    expect(duplicate.status).toBe(409);
    const detail = await request(app).get(url()).set(auth(tokens.member));
    expect(detail.status).toBe(200);
    expect(detail.body.workspace.role).toBe("MEMBER");
  });

  it("prevents MEMBER from managing memberships", async () => {
    const add = await request(app).post(`${url()}/members`).set(auth(tokens.member))
      .send({ email: identities.outsider });
    const change = await request(app).patch(`${url()}/members/${ids.owner}`).set(auth(tokens.member))
      .send({ role: "MEMBER" });
    expect(add.status).toBe(403);
    expect(change.status).toBe(403);
  });

  it("allows OWNER to promote member and prevents changing OWNER", async () => {
    const promoted = await request(app).patch(`${url()}/members/${ids.member}`)
      .set(auth(tokens.owner)).send({ role: "ADMIN" });
    expect(promoted.status).toBe(200);
    expect(promoted.body.member.role).toBe("ADMIN");
    const ownerChange = await request(app).patch(`${url()}/members/${ids.owner}`)
      .set(auth(tokens.owner)).send({ role: "MEMBER" });
    expect(ownerChange.status).toBe(403);
    const adminChange = await request(app).patch(`${url()}/members/${ids.owner}`)
      .set(auth(tokens.member)).send({ role: "ADMIN" });
    expect(adminChange.status).toBe(403);
  });

  it("allows ADMIN to add/remove MEMBER but never grant ADMIN", async () => {
    const forbidden = await request(app).post(`${url()}/members`)
      .set(auth(tokens.member)).send({ email: identities.outsider, role: "ADMIN" });
    expect(forbidden.status).toBe(403);
    const added = await request(app).post(`${url()}/members`)
      .set(auth(tokens.member)).send({ email: identities.outsider, role: "MEMBER" });
    expect(added.status).toBe(201);
    const removed = await request(app).delete(`${url()}/members/${ids.outsider}`)
      .set(auth(tokens.member));
    expect(removed.status).toBe(204);
  });

  it("allows OWNER to demote/remove members and blocks removing owner", async () => {
    const blockOwner = await request(app).delete(`${url()}/members/${ids.owner}`)
      .set(auth(tokens.member));
    expect(blockOwner.status).toBe(403);
    const demote = await request(app).patch(`${url()}/members/${ids.member}`)
      .set(auth(tokens.owner)).send({ role: "MEMBER" });
    expect(demote.status).toBe(200);
    const remove = await request(app).delete(`${url()}/members/${ids.member}`)
      .set(auth(tokens.owner));
    expect(remove.status).toBe(204);
    const afterRemove = await request(app).get(url()).set(auth(tokens.member));
    expect(afterRemove.status).toBe(404);
  });
});
