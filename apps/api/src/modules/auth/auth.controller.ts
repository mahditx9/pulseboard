import type { NextFunction, Request, Response } from "express";
import { AuthError, AuthService } from "./auth.service.js";
import { userRepository } from "./auth.repository.js";
import { loginSchema, registerSchema } from "./auth.schema.js";

const authService = new AuthService(userRepository);

export async function registerController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "VALIDATION_ERROR",
      issues: parsed.error.issues.map(({ path, message }) => ({ path, message })),
    });
    return;
  }

  try {
    const user = await authService.register(parsed.data);
    res.status(201).json({ user });
  } catch (error) {
    next(error);
  }
}

export async function loginController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "VALIDATION_ERROR",
      issues: parsed.error.issues.map(({ path, message }) => ({ path, message })),
    });
    return;
  }

  try {
    const data = await authService.login(parsed.data);
    res.status(200).json(data);
  } catch (error) {
    next(error);
  }
}

export async function meController(
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const userId: unknown = res.locals.authUserId;
  if (typeof userId !== "string") {
    next(new AuthError(401, "UNAUTHORIZED"));
    return;
  }

  try {
    const user = await authService.getCurrentUser(userId);
    res.status(200).json({ user });
  } catch (error) {
    next(error);
  }
}
