import { z } from "zod";

export const taskIdSchema = z.uuid();
export const taskStatusSchema = z.enum(["TODO", "IN_PROGRESS", "IN_REVIEW", "DONE"]);
export const taskPrioritySchema = z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]);
const dueAt = z.iso.datetime({ offset: true });

export const createTaskSchema = z.strictObject({
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(5000).nullable().optional(),
  status: taskStatusSchema.default("TODO"),
  priority: taskPrioritySchema.default("MEDIUM"),
  dueAt: dueAt.nullable().optional(),
  assigneeId: z.uuid().nullable().optional(),
});

export const updateTaskSchema = z.strictObject({
  title: z.string().trim().min(2).max(200).optional(),
  description: z.string().trim().max(5000).nullable().optional(),
  status: taskStatusSchema.optional(),
  priority: taskPrioritySchema.optional(),
  dueAt: dueAt.nullable().optional(),
  assigneeId: z.uuid().nullable().optional(),
}).refine((value) => Object.keys(value).length > 0, "Provide at least one field");

export const listTaskSchema = z.strictObject({
  status: taskStatusSchema.optional(),
  priority: taskPrioritySchema.optional(),
  assigneeId: z.uuid().optional(),
});

export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
export type ListTaskInput = z.infer<typeof listTaskSchema>;
