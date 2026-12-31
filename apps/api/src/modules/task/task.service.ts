import { db } from "../../prisma/db.js";
import type { PostgresTransactionContext } from "@prisma/orm-postgres/runtime";
import type { Contract } from "../../prisma/contract.d.js";
import { AuthError } from "../auth/auth.service.js";
import type { CreateTaskInput, ListTaskInput, UpdateTaskInput } from "./task.schema.js";

function fail(status: number, code: string): never {
  throw new AuthError(status, code);
}

const fields = [
  "id", "projectId", "title", "description", "status", "priority", "position",
  "dueAt", "assigneeId", "createdById", "createdAt", "updatedAt",
] as const;

async function canRead(actorId: string, workspaceId: string, projectId: string) {
  const member = await db.orm.public.WorkspaceMember
    .select("role").where({ workspaceId, userId: actorId }).first();
  // Do not disclose the existence of a workspace to a non-member.
  if (!member) fail(404, "WORKSPACE_NOT_FOUND");
  const project = await db.orm.public.Project
    .select("id").where({ id: projectId, workspaceId }).first();
  if (!project) fail(404, "PROJECT_NOT_FOUND");
  return member.role;
}

// Called inside a transaction for ALL writes. The membership lock serializes
// writes against role changes/removal. The parent lock serializes with project deletion.
async function lockActorAndProject(
  tx: PostgresTransactionContext<Contract>,
  actorId: string,
  workspaceId: string,
  projectId: string,
) {
  const member = await tx.orm.public.WorkspaceMember
    .select("role").where({ workspaceId, userId: actorId }).forUpdate().first();
  if (!member) fail(404, "WORKSPACE_NOT_FOUND");
  const project = await tx.orm.public.Project
    .select("id").where({ id: projectId, workspaceId }).forUpdate().first();
  if (!project) fail(404, "PROJECT_NOT_FOUND");
  return member.role;
}

async function validateAssignee(
  tx: PostgresTransactionContext<Contract>,
  workspaceId: string,
  assigneeId: string | null | undefined,
) {
  if (!assigneeId) return;
  const member = await tx.orm.public.WorkspaceMember
    .select("userId").where({ workspaceId, userId: assigneeId }).forUpdate().first();
  if (!member) fail(400, "ASSIGNEE_NOT_WORKSPACE_MEMBER");
}

export const taskService = {
  async list(actorId: string, workspaceId: string, projectId: string, query: ListTaskInput) {
    await canRead(actorId, workspaceId, projectId);
    return db.orm.public.Task.select(...fields)
      .where({
        projectId,
        ...(query.status ? { status: query.status } : {}),
        ...(query.priority ? { priority: query.priority } : {}),
        ...(query.assigneeId ? { assigneeId: query.assigneeId } : {}),
      })
      .orderBy((t) => t.createdAt.desc())
      .limit(100)
      .all();
  },

  async detail(actorId: string, workspaceId: string, projectId: string, taskId: string) {
    await canRead(actorId, workspaceId, projectId);
    const task = await db.orm.public.Task.select(...fields)
      .where({ id: taskId, projectId }).first();
    if (!task) fail(404, "TASK_NOT_FOUND");
    return task;
  },

  async create(actorId: string, workspaceId: string, projectId: string, input: CreateTaskInput) {
    return db.transaction(async (tx) => {
      await lockActorAndProject(tx, actorId, workspaceId, projectId);
      await validateAssignee(tx, workspaceId, input.assigneeId);
      return tx.orm.public.Task.select(...fields).create({
        projectId,
        createdById: actorId,
        title: input.title,
        description: input.description ?? null,
        status: input.status,
        priority: input.priority,
        assigneeId: input.assigneeId ?? null,
        dueAt: input.dueAt ? new Date(input.dueAt) : null,
      });
    });
  },

  async update(actorId: string, workspaceId: string, projectId: string, taskId: string, input: UpdateTaskInput) {
    return db.transaction(async (tx) => {
      await lockActorAndProject(tx, actorId, workspaceId, projectId);
      const existing = await tx.orm.public.Task.select("id")
        .where({ id: taskId, projectId }).forUpdate().first();
      if (!existing) fail(404, "TASK_NOT_FOUND");
      if (input.assigneeId !== undefined) {
        await validateAssignee(tx, workspaceId, input.assigneeId);
      }
      return tx.orm.public.Task.select(...fields)
        .where({ id: taskId, projectId })
        .update({
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.priority !== undefined ? { priority: input.priority } : {}),
          ...(input.assigneeId !== undefined ? { assigneeId: input.assigneeId } : {}),
          ...(input.dueAt !== undefined ? { dueAt: input.dueAt === null ? null : new Date(input.dueAt) } : {}),
        });
    });
  },

  async remove(actorId: string, workspaceId: string, projectId: string, taskId: string) {
    return db.transaction(async (tx) => {
      const role = await lockActorAndProject(tx, actorId, workspaceId, projectId);
      if (role !== "OWNER" && role !== "ADMIN") fail(403, "FORBIDDEN");
      const task = await tx.orm.public.Task.select("id")
        .where({ id: taskId, projectId }).forUpdate().first();
      if (!task) fail(404, "TASK_NOT_FOUND");
      await tx.orm.public.Task.where({ id: taskId, projectId }).delete();
    });
  },
};
