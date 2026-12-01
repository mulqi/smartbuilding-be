import { Role } from "@prisma/client";
import { Router } from "express";
import { authenticate, requireRole } from "../../middlewares/auth";
import { validateRequest } from "../../middlewares/validate";
import {
  getUsers,
  patchOwnPassword,
  patchOwnProfile,
  postOwnRecoveryPin,
  patchUser,
  postUser,
  removeUser,
} from "./user.controller";
import {
  changePasswordBodySchema,
  createUserBodySchema,
  setRecoveryPinBodySchema,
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
userRoutes.post(
  "/me/recovery-pin",
  validateRequest({ body: setRecoveryPinBodySchema }),
  postOwnRecoveryPin,
);

userRoutes.get("/", requireRole(Role.SUPER_ADMIN, Role.BUILDING_ADMIN), getUsers);
userRoutes.post(
  "/",
  requireRole(Role.SUPER_ADMIN, Role.BUILDING_ADMIN),
  validateRequest({ body: createUserBodySchema }),
  postUser,
);
userRoutes.patch(
  "/:id",
  requireRole(Role.SUPER_ADMIN, Role.BUILDING_ADMIN),
  validateRequest({ params: userIdParamsSchema, body: updateUserBodySchema }),
  patchUser,
);
userRoutes.delete(
  "/:id",
  requireRole(Role.SUPER_ADMIN, Role.BUILDING_ADMIN),
  validateRequest({ params: userIdParamsSchema }),
  removeUser,
);
