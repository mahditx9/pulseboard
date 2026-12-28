import type { ErrorRequestHandler } from "express";
import { AuthError } from "./auth.service.js";

export const authErrorHandler: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
  if (error instanceof AuthError) {
    res.status(error.statusCode).json({ error: error.code });
    return;
  }

  console.error("Unhandled API error:", error);
  res.status(500).json({ error: "INTERNAL_SERVER_ERROR" });
};
