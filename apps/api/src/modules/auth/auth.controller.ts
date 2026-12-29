import type { NextFunction, Request, Response } from "express";
import { AuthError, AuthService } from "./auth.service.js";
import { userRepository } from "./auth.repository.js";
import { loginSchema, registerSchema } from "./auth.schema.js";
import { clearRefreshCookie, readRefreshCookie, setRefreshCookie } from "./auth.cookies.js";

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
    const { refreshToken, refreshExpiresAt, ...data } = await authService.login(parsed.data);
    setRefreshCookie(res, { refreshToken, refreshExpiresAt });
    res.setHeader("Cache-Control", "no-store");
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


export async function refreshController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const token = readRefreshCookie(req);
    if (!token) throw new AuthError(401, "INVALID_REFRESH_TOKEN");

    const { refreshToken, refreshExpiresAt, userId: _userId, ...data } =
      await authService.refresh(token);
    setRefreshCookie(res, { refreshToken, refreshExpiresAt });
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json(data);
  } catch (error) {
    if (error instanceof AuthError) clearRefreshCookie(res);
    next(error);
  }
}

export async function logoutController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    await authService.logout(readRefreshCookie(req));
    clearRefreshCookie(res);
    res.sendStatus(204);
  } catch (error) {
    next(error);
  }
}
