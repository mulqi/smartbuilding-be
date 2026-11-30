import { Router } from "express";
import { Role } from "@prisma/client";
import { authenticate, requireRole } from "../../middlewares/auth";
import { validateRequest } from "../../middlewares/validate";
import { buildingIdParamsSchema, createBuildingBodySchema } from "./building.schema";
import { getBuildings, getOverview, health, postBuilding } from "./building.controller";

export const buildingRoutes = Router();

buildingRoutes.get("/health", health);
buildingRoutes.use("/buildings", authenticate);
buildingRoutes.get("/buildings", getBuildings);
buildingRoutes.post(
  "/buildings",
  requireRole(Role.ADMIN),
  validateRequest({ body: createBuildingBodySchema }),
  postBuilding,
);
buildingRoutes.get(
  "/buildings/:buildingId/overview",
  validateRequest({ params: buildingIdParamsSchema }),
  getOverview,
);
