import { Role } from "@prisma/client";
import { Router } from "express";
import { authenticate, requireRole } from "../../middlewares/auth";
import { validateRequest } from "../../middlewares/validate";
import {
  getUsers,
  patchOwnPassword,
  patchOwnProfile,
  patchUser,
  postUser,
  removeUser,
} from "./user.controller";
import {
  changePasswordBodySchema,
  createUserBodySchema,
  updateProfileBodySchema,
  updateUserBodySchema,
  userIdParamsSchema,
} from "./user.schema";

export const userRoutes = Router();

userRoutes.use(authenticate);
userRoutes.patch("/me", validateRequest({ body: updateProfileBodySchema }), patchOwnProfile);
userRoutes.patch(
  "/me/password",
  validateRequest({ body: changePasswordBodySchema }),
  patchOwnPassword,
);

userRoutes.use(requireRole(Role.ADMIN));
userRoutes.get("/", getUsers);
userRoutes.post("/", validateRequest({ body: createUserBodySchema }), postUser);
userRoutes.patch(
  "/:id",
  validateRequest({ params: userIdParamsSchema, body: updateUserBodySchema }),
  patchUser,
);
userRoutes.delete("/:id", validateRequest({ params: userIdParamsSchema }), removeUser);
