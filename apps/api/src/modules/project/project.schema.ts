import { z } from "zod";

// Client-provided IDs and project keys are validated before reaching the ORM.
export const projectIdSchema = z.uuid();
export const createProjectSchema = z.strictObject({
  name: z.string().trim().min(2).max(100),
  key: z.string().trim().toUpperCase()
    .regex(/^[A-Z][A-Z0-9]{1,9}$/, "Use 2-10 uppercase letters/digits, starting with a letter"),
  description: z.string().trim().max(2000).optional(),
});
export const updateProjectSchema = z.strictObject({
  name: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
}).refine((value) => Object.keys(value).length > 0, "Supply at least one field");

export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;
