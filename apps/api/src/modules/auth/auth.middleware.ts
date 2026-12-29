import type { RequestHandler } from "express";
import { errors } from "jose";
import { z } from "zod";
import { AuthError } from "./auth.service.js";
import { verifyAccessToken } from "./auth.tokens.js";

// Validate the token before any protected controller runs.
export const requireAuth: RequestHandler = async (req, res, next) => {
  const authorization = req.get("authorization") ?? "";
  const match = /^Bearer ([^\s]+)$/i.exec(authorization);

  if (!match) {
    next(new AuthError(401, "UNAUTHORIZED"));
    return;
  }

  try {
    const userId = await verifyAccessToken(match[1]!);
    if (!z.uuid().safeParse(userId).success) {
      next(new AuthError(401, "INVALID_ACCESS_TOKEN"));
      return;
    }

    // Request-scoped context; never trust a client-supplied user ID.
    res.locals.authUserId = userId;
    next();
  } catch (error) {
    if (error instanceof errors.JOSEError) {
      next(new AuthError(401, "INVALID_ACCESS_TOKEN"));
      return;
    }
    // E.g. missing JWT_SECRET is a server error, not invalid credentials.
    next(error);
  }
};
