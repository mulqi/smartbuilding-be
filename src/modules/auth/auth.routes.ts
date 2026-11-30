import { Router } from "express";
import { authenticate } from "../../middlewares/auth";
import { authLimiter } from "../../middlewares/rateLimiter";
import { validateRequest } from "../../middlewares/validate";
import { getMe, login, logout } from "./auth.controller";
import { loginBodySchema } from "./auth.schema";

export const authRoutes = Router();

authRoutes.post("/login", authLimiter, validateRequest({ body: loginBodySchema }), login);
authRoutes.get("/me", authenticate, getMe);
authRoutes.post("/logout", authenticate, logout);
