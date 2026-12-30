import express from "express";

import { dbHealthRouter } from "./routes/db-health.route.js";

import { authRouter } from "./modules/auth/auth.route.js";
import { authErrorHandler } from "./modules/auth/auth.error-handler.js";
import { workspaceRouter } from "./modules/workspace/workspace.route.js";

export const app = express();

app.use(express.json({ limit: "32kb" }));

app.get("/health", (_req, res) => {
  return res.status(200).json({
    status: "ok",
    service: "pulseboard-api",
  });
});

app.use("/api/workspaces", workspaceRouter);
app.use("/health/db", dbHealthRouter);
app.use("/api/auth",authRouter);
app.use(authErrorHandler);