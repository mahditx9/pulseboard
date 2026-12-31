import { Router, type NextFunction, type Request, type Response } from "express";
import { AuthError } from "../auth/auth.service.js";
import { requireAuth } from "../auth/auth.middleware.js";
import { workspaceIdSchema } from "../workspace/workspace.schema.js";
import { projectIdSchema } from "../project/project.schema.js";
import { taskService } from "./task.service.js";
import { createTaskSchema, listTaskSchema, taskIdSchema, updateTaskSchema } from "./task.schema.js";

// Mount at /api/workspaces/:workspaceId/projects/:projectId/tasks
export const taskRouter = Router({ mergeParams: true });
taskRouter.use(requireAuth);

function actor(res: Response): string {
  const id: unknown = res.locals.authUserId;
  if (typeof id !== "string") throw new AuthError(401, "UNAUTHORIZED");
  return id;
}
function params(req: Request) {
  const ws = workspaceIdSchema.safeParse(req.params.workspaceId);
  const project = projectIdSchema.safeParse(req.params.projectId);
  if (!ws.success || !project.success) throw new AuthError(400, "INVALID_PROJECT_SCOPE");
  return { workspaceId: ws.data, projectId: project.data };
}
function taskId(req: Request): string {
  const result = taskIdSchema.safeParse(req.params.taskId);
  if (!result.success) throw new AuthError(400, "INVALID_TASK_ID");
  return result.data;
}
function handle(fn: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve().then(() => fn(req, res)).catch(next);
  };
}

taskRouter.get("/", handle(async (req, res) => {
  const query = listTaskSchema.safeParse(req.query);
  if (!query.success) throw new AuthError(400, "INVALID_TASK_FILTER");
  const scope = params(req);
  const tasks = await taskService.list(actor(res), scope.workspaceId, scope.projectId, query.data);
  res.status(200).json({ tasks });
}));
taskRouter.post("/", handle(async (req, res) => {
  const input = createTaskSchema.safeParse(req.body);
  if (!input.success) throw new AuthError(400, "INVALID_TASK_INPUT");
  const scope = params(req);
  const task = await taskService.create(actor(res), scope.workspaceId, scope.projectId, input.data);
  res.status(201).json({ task });
}));
taskRouter.get("/:taskId", handle(async (req, res) => {
  const scope = params(req);
  const task = await taskService.detail(actor(res), scope.workspaceId, scope.projectId, taskId(req));
  res.status(200).json({ task });
}));
taskRouter.patch("/:taskId", handle(async (req, res) => {
  const input = updateTaskSchema.safeParse(req.body);
  if (!input.success) throw new AuthError(400, "INVALID_TASK_INPUT");
  const scope = params(req);
  const task = await taskService.update(actor(res), scope.workspaceId, scope.projectId, taskId(req), input.data);
  res.status(200).json({ task });
}));
taskRouter.delete("/:taskId", handle(async (req, res) => {
  const scope = params(req);
  await taskService.remove(actor(res), scope.workspaceId, scope.projectId, taskId(req));
  res.sendStatus(204);
}));
