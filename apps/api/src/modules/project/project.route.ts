import { Router, type NextFunction, type Request, type Response } from "express";
import { AuthError } from "../auth/auth.service.js";
import { requireAuth } from "../auth/auth.middleware.js";
import { workspaceIdSchema } from "../workspace/workspace.schema.js";
import { projectService } from "./project.service.js";
import { createProjectSchema, projectIdSchema, updateProjectSchema } from "./project.schema.js";

// Mount at /api/workspaces/:workspaceId/projects; mergeParams preserves workspaceId.
export const projectRouter = Router({ mergeParams: true });
projectRouter.use(requireAuth);

function actorId(res: Response): string {
  const value: unknown = res.locals.authUserId;
  if (typeof value !== "string") throw new AuthError(401, "UNAUTHORIZED");
  return value;
}
function workspaceId(req: Request): string {
  const parsed = workspaceIdSchema.safeParse(req.params.workspaceId);
  if (!parsed.success) throw new AuthError(400, "INVALID_WORKSPACE_ID");
  return parsed.data;
}
function projectId(req: Request): string {
  const parsed = projectIdSchema.safeParse(req.params.projectId);
  if (!parsed.success) throw new AuthError(400, "INVALID_PROJECT_ID");
  return parsed.data;
}
function handle(fn: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve().then(() => fn(req, res)).catch(next);
  };
}

projectRouter.get("/", handle(async (req, res) => {
  const projects = await projectService.list(actorId(res), workspaceId(req));
  res.status(200).json({ projects });
}));
projectRouter.post("/", handle(async (req, res) => {
  const parsed = createProjectSchema.safeParse(req.body);
  if (!parsed.success) throw new AuthError(400, "INVALID_PROJECT_INPUT");
  const project = await projectService.create(actorId(res), workspaceId(req), parsed.data);
  res.status(201).json({ project });
}));
projectRouter.get("/:projectId", handle(async (req, res) => {
  const project = await projectService.detail(actorId(res), workspaceId(req), projectId(req));
  res.status(200).json({ project });
}));
projectRouter.patch("/:projectId", handle(async (req, res) => {
  const parsed = updateProjectSchema.safeParse(req.body);
  if (!parsed.success) throw new AuthError(400, "INVALID_PROJECT_INPUT");
  const project = await projectService.update(actorId(res), workspaceId(req), projectId(req), parsed.data);
  res.status(200).json({ project });
}));
projectRouter.delete("/:projectId", handle(async (req, res) => {
  await projectService.remove(actorId(res), workspaceId(req), projectId(req));
  res.sendStatus(204);
}));
