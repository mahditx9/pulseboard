import { db } from "../../prisma/db.js";
import { AuthError } from "../auth/auth.service.js";
import type { AddWorkspaceMemberInput, CreateWorkspaceInput, WorkspaceRole } from "./workspace.schema.js";

function failure(status: number, code: string): never {
  throw new AuthError(status, code);
}

function uniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null &&
    "sqlState" in error && error.sqlState === "23505";
}

// A missing workspace and an inaccessible workspace both respond 404.
// No endpoint uses client-provided workspace roles as an authorization source.
async function membership(workspaceId: string, actorId: string) {
  const row = await db.orm.public.WorkspaceMember
    .select("role")
    .where({ workspaceId, userId: actorId })
    .first();
  if (!row) failure(404, "WORKSPACE_NOT_FOUND");
  return row;
}

export const workspaceService = {
  async create(actorId: string, input: CreateWorkspaceInput) {
    const user = await db.orm.public.User.select("id").whereUnique({ id: actorId }).first();
    if (!user) failure(401, "INVALID_ACCESS_TOKEN");

    try {
      return await db.transaction(async (tx) => {
        const workspace = await tx.orm.public.Workspace
          .select("id", "name", "slug", "ownerId", "createdAt")
          .create({ name: input.name, slug: input.slug, ownerId: actorId });
        await tx.orm.public.WorkspaceMember.create({
          workspaceId: workspace.id,
          userId: actorId,
          role: "OWNER",
        });
        return { ...workspace, role: "OWNER" as const };
      });
    } catch (error) {
      if (uniqueViolation(error)) failure(409, "WORKSPACE_SLUG_TAKEN");
      throw error;
    }
  },

  async list(actorId: string) {
    // Relation projection prevents reading other users' workspaces.
    // The nested select avoids loading unrelated workspace data.
    const rows = await db.orm.public.WorkspaceMember
      .select("role", "workspaceId")
      .where({ userId: actorId })
      .include("workspace", (q) => q.select("id", "name", "slug", "ownerId", "createdAt"))
      .all();
    return rows.map((row) => ({ ...row.workspace, role: row.role }));
  },

  async detail(actorId: string, workspaceId: string) {
    const { role } = await membership(workspaceId, actorId);
    const workspace = await db.orm.public.Workspace
      .select("id", "name", "slug", "ownerId", "createdAt")
      .whereUnique({ id: workspaceId })
      .first();
    if (!workspace) failure(404, "WORKSPACE_NOT_FOUND");
    return { ...workspace, role };
  },

  async members(actorId: string, workspaceId: string) {
    await membership(workspaceId, actorId);
    return db.orm.public.WorkspaceMember
      .select("role", "userId", "joinedAt")
      .where({ workspaceId })
      .include("user", (q) => q.select("id", "email", "name"))
      .all();
  },

  async addMember(actorId: string, workspaceId: string, input: AddWorkspaceMemberInput) {
    try {
      return await db.transaction(async (tx) => {
        // Lock the actor's membership so a concurrent demotion cannot authorize this write.
        const actor = await tx.orm.public.WorkspaceMember
          .select("role")
          .where({ workspaceId, userId: actorId })
          .forUpdate().first();
        if (!actor) failure(404, "WORKSPACE_NOT_FOUND");
        if (actor.role === "MEMBER") failure(403, "FORBIDDEN");
        if (actor.role !== "OWNER" && input.role === "ADMIN") failure(403, "FORBIDDEN");

        const user = await tx.orm.public.User.select("id", "email", "name")
          .whereUnique({ email: input.email }).first();
        if (!user) failure(404, "USER_NOT_FOUND");
        if (user.id === actorId) failure(409, "MEMBER_ALREADY_EXISTS");

        const row = await tx.orm.public.WorkspaceMember
          .select("role", "userId", "joinedAt")
          .create({ workspaceId, userId: user.id, role: input.role });
        return { ...row, user };
      });
    } catch (error) {
      if (uniqueViolation(error)) failure(409, "MEMBER_ALREADY_EXISTS");
      throw error;
    }
  },

  async setRole(actorId: string, workspaceId: string, targetId: string, role: "ADMIN" | "MEMBER") {
    return db.transaction(async (tx) => {
      const actor = await tx.orm.public.WorkspaceMember
        .select("role").where({ workspaceId, userId: actorId }).forUpdate().first();
      if (!actor) failure(404, "WORKSPACE_NOT_FOUND");
      if (actor.role !== "OWNER") failure(403, "FORBIDDEN");

      const target = await tx.orm.public.WorkspaceMember
        .select("role").where({ workspaceId, userId: targetId }).forUpdate().first();
      if (!target) failure(404, "MEMBER_NOT_FOUND");
      if (target.role === "OWNER") failure(403, "CANNOT_CHANGE_OWNER");

      await tx.orm.public.WorkspaceMember
        .where({ workspaceId, userId: targetId })
        .update({ role }); // Prisma 8 rc.28; NOT updateFirst()
      return { userId: targetId, role };
    });
  },

  async removeMember(actorId: string, workspaceId: string, targetId: string) {
    return db.transaction(async (tx) => {
      const actor = await tx.orm.public.WorkspaceMember
        .select("role").where({ workspaceId, userId: actorId }).forUpdate().first();
      if (!actor) failure(404, "WORKSPACE_NOT_FOUND");
      if (actor.role === "MEMBER") failure(403, "FORBIDDEN");
      if (targetId === actorId) failure(403, "CANNOT_REMOVE_SELF");

      const target = await tx.orm.public.WorkspaceMember
        .select("role").where({ workspaceId, userId: targetId }).forUpdate().first();
      if (!target) failure(404, "MEMBER_NOT_FOUND");
      if (target.role === "OWNER") failure(403, "CANNOT_REMOVE_OWNER");
      if (actor.role === "ADMIN" && target.role !== "MEMBER") failure(403, "FORBIDDEN");

      await tx.orm.public.WorkspaceMember
        .where({ workspaceId, userId: targetId }).delete(); // Prisma 8 rc.28
    });
  },
};
