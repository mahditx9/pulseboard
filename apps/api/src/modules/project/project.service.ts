import { db } from "../../prisma/db.js";
import { AuthError } from "../auth/auth.service.js";
import type { CreateProjectInput, UpdateProjectInput } from "./project.schema.js";

function fail(status: number, code: string): never {
  throw new AuthError(status, code);
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null &&
    "sqlState" in error && error.sqlState === "23505";
}

async function getMemberRole(actorId: string, workspaceId: string) {
  const member = await db.orm.public.WorkspaceMember
    .select("role")
    .where({ workspaceId, userId: actorId })
    .first();
  // Never reveal whether an inaccessible workspace exists.
  if (!member) fail(404, "WORKSPACE_NOT_FOUND");
  return member.role;
}

const projectFields = [
  "id", "workspaceId", "name", "key", "description", "createdById", "createdAt", "updatedAt",
] as const;

export const projectService = {
  async list(actorId: string, workspaceId: string) {
    await getMemberRole(actorId, workspaceId);
    return db.orm.public.Project
      .select(...projectFields)
      .where({ workspaceId })
      .orderBy((p) => p.createdAt.desc())
      .limit(100)
      .all();
  },

  async detail(actorId: string, workspaceId: string, projectId: string) {
    await getMemberRole(actorId, workspaceId);
    const project = await db.orm.public.Project
      .select(...projectFields)
      .where({ id: projectId, workspaceId })
      .first();
    if (!project) fail(404, "PROJECT_NOT_FOUND");
    return project;
  },

  async create(actorId: string, workspaceId: string, input: CreateProjectInput) {
    try {
      return await db.transaction(async (tx) => {
        const member = await tx.orm.public.WorkspaceMember
          .select("role")
          .where({ workspaceId, userId: actorId })
          .forUpdate()
          .first();
        if (!member) fail(404, "WORKSPACE_NOT_FOUND");
        if (member.role !== "OWNER" && member.role !== "ADMIN") fail(403, "FORBIDDEN");
        return tx.orm.public.Project
          .select(...projectFields)
          .create({
            workspaceId,
            createdById: actorId,
            name: input.name,
            key: input.key,
            description: input.description ?? null,
          });
      });
    } catch (error) {
      if (isUniqueViolation(error)) fail(409, "PROJECT_KEY_TAKEN");
      throw error;
    }
  },

  async update(actorId: string, workspaceId: string, projectId: string, input: UpdateProjectInput) {
    return db.transaction(async (tx) => {
      const member = await tx.orm.public.WorkspaceMember
        .select("role")
        .where({ workspaceId, userId: actorId })
        .forUpdate()
        .first();
      if (!member) fail(404, "WORKSPACE_NOT_FOUND");
      if (member.role !== "OWNER" && member.role !== "ADMIN") fail(403, "FORBIDDEN");
      const existing = await tx.orm.public.Project
        .select("id")
        .where({ id: projectId, workspaceId })
        .forUpdate()
        .first();
      if (!existing) fail(404, "PROJECT_NOT_FOUND");
      // No key update: project keys stay stable for future task identifiers.
      return tx.orm.public.Project
        .select(...projectFields)
        .where({ id: projectId, workspaceId })
        .update(input);
    });
  },

  async remove(actorId: string, workspaceId: string, projectId: string) {
    return db.transaction(async (tx) => {
      const member = await tx.orm.public.WorkspaceMember
        .select("role")
        .where({ workspaceId, userId: actorId })
        .forUpdate()
        .first();
      if (!member) fail(404, "WORKSPACE_NOT_FOUND");
      if (member.role !== "OWNER" && member.role !== "ADMIN") fail(403, "FORBIDDEN");
      // Lock parent row; FK checks for concurrent Task inserts are serialized
      // against the lock. Never rely on Project -> Task ON DELETE CASCADE here.
      const project = await tx.orm.public.Project
        .select("id")
        .where({ id: projectId, workspaceId })
        .forUpdate()
        .first();
      if (!project) fail(404, "PROJECT_NOT_FOUND");
      const task = await tx.orm.public.Task
        .select("id")
        .where({ projectId })
        .first();
      if (task) fail(409, "PROJECT_HAS_TASKS");
      await tx.orm.public.Project.where({ id: projectId, workspaceId }).delete();
    });
  },
};
