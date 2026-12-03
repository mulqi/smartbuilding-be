import { Router } from "express";
import { Role } from "@prisma/client";
import { authenticate, requireRole } from "../../middlewares/auth";
import { commandLimiter } from "../../middlewares/rateLimiter";
import { validateRequest } from "../../middlewares/validate";
import {
  getDevices,
  patchDevice,
  patchDeviceToggle,
  postBulkDeviceToggle,
  postDevice,
  removeDevice,
} from "./device.controller";
import {
  bulkToggleDevicesBodySchema,
  createDeviceBodySchema,
  deviceIdParamsSchema,
  listDevicesQuerySchema,
  toggleDeviceBodySchema,
  updateDeviceBodySchema,
} from "./device.schema";

export const deviceRoutes = Router();

deviceRoutes.use(authenticate);
deviceRoutes.get("/", validateRequest({ query: listDevicesQuerySchema }), getDevices);
deviceRoutes.post(
  "/bulk-toggle",
  commandLimiter,
  validateRequest({ body: bulkToggleDevicesBodySchema }),
  postBulkDeviceToggle,
);
deviceRoutes.post(
  "/",
  requireRole(Role.SUPER_ADMIN, Role.BUILDING_ADMIN),
  validateRequest({ body: createDeviceBodySchema }),
  postDevice,
);
deviceRoutes.patch(
  "/:id/toggle",
  commandLimiter,
  validateRequest({ params: deviceIdParamsSchema, body: toggleDeviceBodySchema }),
  patchDeviceToggle,
);
deviceRoutes.post(
  "/:id/toggle",
  commandLimiter,
  validateRequest({ params: deviceIdParamsSchema, body: toggleDeviceBodySchema }),
  patchDeviceToggle,
);
deviceRoutes.patch(
  "/:id",
  requireRole(Role.SUPER_ADMIN, Role.BUILDING_ADMIN),
  validateRequest({ params: deviceIdParamsSchema, body: updateDeviceBodySchema }),
  patchDevice,
);
deviceRoutes.put(
  "/:id",
  requireRole(Role.SUPER_ADMIN, Role.BUILDING_ADMIN),
  validateRequest({ params: deviceIdParamsSchema, body: updateDeviceBodySchema }),
  patchDevice,
);
deviceRoutes.delete(
  "/:id",
  requireRole(Role.SUPER_ADMIN, Role.BUILDING_ADMIN),
  validateRequest({ params: deviceIdParamsSchema }),
  removeDevice,
);
