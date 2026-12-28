import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { loginController, registerController } from "./auth.controller.js";

export const authRouter = Router();

// Basic in-memory throttle for a single API process; use a shared store for multi-node deployments.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
});

authRouter.post("/register", authLimiter, registerController);
authRouter.post("/login", authLimiter, loginController);
