import { Router, type NextFunction, type Request, type Response } from "express";
import { AuthError } from "../auth/auth.service.js";
import { requireAuth } from "../auth/auth.middleware.js";
import { workspaceService } from "./workspace.service.js";
import {
  addWorkspaceMemberSchema,
  changeWorkspaceRoleSchema,
  createWorkspaceSchema,
  workspaceIdSchema,
} from "./workspace.schema.js";

export const workspaceRouter = Router();
workspaceRouter.use(requireAuth);

function actorId(res: Response): string {
  const id: unknown = res.locals.authUserId;
  if (typeof id !== "string") throw new AuthError(401, "UNAUTHORIZED");
  return id;
}

function workspaceId(req: Request): string {
  const id = req.params.workspaceId;
  const result = workspaceIdSchema.safeParse(id);
  if (!result.success) throw new AuthError(400, "INVALID_WORKSPACE_ID");
  return result.data;
}

function targetId(req: Request): string {
  const id = req.params.userId;
  const result = workspaceIdSchema.safeParse(id);
  if (!result.success) throw new AuthError(400, "INVALID_USER_ID");
  return result.data;
}

function handle(fn: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve().then(() => fn(req, res)).catch(next);
  };
}

workspaceRouter.post("/", handle(async (req, res) => {
  const parsed = createWorkspaceSchema.safeParse(req.body);
  if (!parsed.success) throw new AuthError(400, "INVALID_WORKSPACE_INPUT");
  const workspace = await workspaceService.create(actorId(res), parsed.data);
  res.status(201).json({ workspace });
}));

workspaceRouter.get("/", handle(async (_req, res) => {
  const workspaces = await workspaceService.list(actorId(res));
  res.status(200).json({ workspaces });
}));

workspaceRouter.get("/:workspaceId", handle(async (req, res) => {
  const workspace = await workspaceService.detail(actorId(res), workspaceId(req));
  res.status(200).json({ workspace });
}));

workspaceRouter.get("/:workspaceId/members", handle(async (req, res) => {
  const members = await workspaceService.members(actorId(res), workspaceId(req));
  res.status(200).json({ members });
}));

workspaceRouter.post("/:workspaceId/members", handle(async (req, res) => {
  const parsed = addWorkspaceMemberSchema.safeParse(req.body);
  if (!parsed.success) throw new AuthError(400, "INVALID_MEMBER_INPUT");
  const member = await workspaceService.addMember(actorId(res), workspaceId(req), parsed.data);
  res.status(201).json({ member });
}));

workspaceRouter.patch("/:workspaceId/members/:userId", handle(async (req, res) => {
  const parsed = changeWorkspaceRoleSchema.safeParse(req.body);
  if (!parsed.success) throw new AuthError(400, "INVALID_ROLE_INPUT");
  const member = await workspaceService.setRole(actorId(res), workspaceId(req), targetId(req), parsed.data.role);
  res.status(200).json({ member });
}));

workspaceRouter.delete("/:workspaceId/members/:userId", handle(async (req, res) => {
  await workspaceService.removeMember(actorId(res), workspaceId(req), targetId(req));
  res.sendStatus(204);
}));
