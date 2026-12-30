import { z } from "zod";

export const workspaceIdSchema = z.uuid();
export const createWorkspaceSchema = z.strictObject({
  name: z.string().trim().min(2).max(80),
  slug: z.string().trim().toLowerCase().min(3).max(48)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers and hyphens"),
});
export const addWorkspaceMemberSchema = z.strictObject({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  role: z.enum(["MEMBER", "ADMIN"]).default("MEMBER"),
});
export const changeWorkspaceRoleSchema = z.strictObject({
  role: z.enum(["MEMBER", "ADMIN"]),
});

export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;
export type AddWorkspaceMemberInput = z.infer<typeof addWorkspaceMemberSchema>;
export type WorkspaceRole = "OWNER" | "ADMIN" | "MEMBER";
