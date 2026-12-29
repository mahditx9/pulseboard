import type { Request, RequestHandler, Response } from "express";
import type { IssuedSession } from "./auth.sessions.js";

const COOKIE_NAME = "pulseboard_refresh";
const COOKIE_PATH = "/api/auth";

function cookieOptions() {
  return {
    httpOnly: true as const,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict" as const,
    path: COOKIE_PATH,
  };
}

export function setRefreshCookie(res: Response, session: IssuedSession): void {
  res.cookie(COOKIE_NAME, session.refreshToken, {
    ...cookieOptions(),
    maxAge: Math.max(0, session.refreshExpiresAt.getTime() - Date.now()),
  });
}

export function clearRefreshCookie(res: Response): void {
  res.clearCookie(COOKIE_NAME, cookieOptions());
}

export function readRefreshCookie(req: Request): string | null {
  const cookieHeader = req.get("cookie") ?? "";
  // The token uses only UUID/base64url characters: no percent-decoding needed.
  for (const piece of cookieHeader.split(";")) {
    const trimmed = piece.trim();
    if (trimmed.startsWith(`${COOKIE_NAME}=`)) {
      return trimmed.slice(COOKIE_NAME.length + 1) || null;
    }
  }
  return null;
}

// SameSite=Strict is useful but not sufficient against same-site cross-origin
// requests. Browser requests with an Origin must match our configured Web app.
export const requireTrustedOrigin: RequestHandler = (req, res, next) => {
  const origin = req.get("origin");
  if (!origin) return next(); // Non-browser clients (curl/tests) need no Origin.

  const permitted = new URL(process.env.WEB_ORIGIN ?? "http://localhost:3000").origin;
  if (origin !== permitted) {
    res.status(403).json({ error: "UNTRUSTED_ORIGIN" });
    return;
  }
  next();
};
