import express from "express";

import { dbHealthRouter } from "./routes/db-health.route.js";

export const app = express();

app.use(express.json({ limit: "32kb" }));

app.get("/health", (_req, res) => {
  return res.status(200).json({
    status: "ok",
    service: "pulseboard-api",
  });
});

app.use("/health/db", dbHealthRouter);