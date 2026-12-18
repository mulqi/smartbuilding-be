import { Router } from "express";
import { Role } from "@prisma/client";
import { authenticate, requireRole } from "../../middlewares/auth";
import { validateRequest } from "../../middlewares/validate";
import {
  photoParams,
  photoQuery,
  buildingIdParamsSchema,
  buildingIdPathParamsSchema,
  createBuildingBodySchema,
  updateBuildingBodySchema,
} from "./building.schema";
import {
  getPhotoFile,
  getBuildings,
  getPhotos,
  getOverview,
  health,
  patchBuilding,
  postBuilding,
  removeBuilding,
} from "./building.controller";

export const buildingRoutes = Router();

buildingRoutes.get("/health", health);
buildingRoutes.use("/buildings", authenticate);
buildingRoutes.get("/buildings", getBuildings);
buildingRoutes.get(
  "/buildings/:id/photos",
  validateRequest({ params: buildingIdPathParamsSchema, query: photoQuery }),
  getPhotos,
);
buildingRoutes.get(
  "/buildings/:id/photos/:key",
  validateRequest({ params: photoParams }),
  getPhotoFile,
);
buildingRoutes.post(
  "/buildings",
  requireRole(Role.SUPER_ADMIN),
  validateRequest({ body: createBuildingBodySchema }),
  postBuilding,
);
buildingRoutes.patch(
  "/buildings/:id",
  requireRole(Role.SUPER_ADMIN, Role.BUILDING_ADMIN),
  validateRequest({ params: buildingIdPathParamsSchema, body: updateBuildingBodySchema }),
  patchBuilding,
);
buildingRoutes.put(
  "/buildings/:id",
  requireRole(Role.SUPER_ADMIN, Role.BUILDING_ADMIN),
  validateRequest({ params: buildingIdPathParamsSchema, body: updateBuildingBodySchema }),
  patchBuilding,
);
buildingRoutes.delete(
  "/buildings/:id",
  requireRole(Role.SUPER_ADMIN),
  validateRequest({ params: buildingIdPathParamsSchema }),
  removeBuilding,
);
buildingRoutes.get(
  "/buildings/:buildingId/overview",
  validateRequest({ params: buildingIdParamsSchema }),
  getOverview,
);
