import { Router } from "express";

import { db } from "../prisma/db.js";

export const dbHealthRouter = Router();

dbHealthRouter.get("/", async (_req, res) => {
  try {
    await db.orm.public.User
      .select("id")
      .limit(1)
      .all();

    return res.status(200).json({
      status: "ok",
      database: "connected",
    });
  } catch (error) {
    console.error("Database health check failed:", error);

    return res.status(503).json({
      status: "error",
      database: "unavailable",
    });
  }
});