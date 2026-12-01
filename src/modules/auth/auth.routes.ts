import { Router } from "express";
import { authenticate } from "../../middlewares/auth";
import { authLimiter } from "../../middlewares/rateLimiter";
import { validateRequest } from "../../middlewares/validate";
import { getMe, login, logout, resetPassword } from "./auth.controller";
import { loginBodySchema, resetPasswordBodySchema } from "./auth.schema";

export const authRoutes = Router();

authRoutes.post("/login", authLimiter, validateRequest({ body: loginBodySchema }), login);
authRoutes.post(
  "/reset-password",
  authLimiter,
  validateRequest({ body: resetPasswordBodySchema }),
  resetPassword,
);
authRoutes.get("/me", authenticate, getMe);
authRoutes.post("/logout", authenticate, logout);
