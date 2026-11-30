import { Router } from "express";
import { z } from "zod";
import { validateRequest } from "../../middlewares/validate";
import { getBuildings, getOverview, health } from "./building.controller";

export const buildingRoutes = Router();
const buildingIdParamsSchema = z.object({ buildingId: z.string().min(1) });

buildingRoutes.get("/health", health);
buildingRoutes.get("/buildings", getBuildings);
buildingRoutes.get(
  "/buildings/:buildingId/overview",
  validateRequest({ params: buildingIdParamsSchema }),
  getOverview,
);
