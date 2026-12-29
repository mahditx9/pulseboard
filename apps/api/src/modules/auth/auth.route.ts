import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { loginController, logoutController, meController, refreshController, registerController } from "./auth.controller.js";
import { requireTrustedOrigin } from "./auth.cookies.js";

import { requireAuth } from "./auth.middleware.js";

export const authRouter = Router();

// Basic in-memory throttle for a single API process; use a shared store for multi-node deployments.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
});

authRouter.post("/register", authLimiter, registerController);
authRouter.post("/login", authLimiter, requireTrustedOrigin, loginController);
authRouter.post("/refresh", authLimiter, requireTrustedOrigin, refreshController);
authRouter.post("/logout", requireTrustedOrigin, logoutController);

authRouter.get("/me", requireAuth, meController);
