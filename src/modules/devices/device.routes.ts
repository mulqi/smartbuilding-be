import { Router } from "express";
import { validateRequest } from "../../middlewares/validate";
import {
  getDevices,
  patchDevice,
  patchDeviceToggle,
  postDevice,
  removeDevice,
} from "./device.controller";
import {
  createDeviceBodySchema,
  deviceIdParamsSchema,
  listDevicesQuerySchema,
  toggleDeviceBodySchema,
  updateDeviceBodySchema,
} from "./device.schema";

export const deviceRoutes = Router();

deviceRoutes.get("/", validateRequest({ query: listDevicesQuerySchema }), getDevices);
deviceRoutes.post("/", validateRequest({ body: createDeviceBodySchema }), postDevice);
deviceRoutes.patch(
  "/:id/toggle",
  validateRequest({ params: deviceIdParamsSchema, body: toggleDeviceBodySchema }),
  patchDeviceToggle,
);
deviceRoutes.patch(
  "/:id",
  validateRequest({ params: deviceIdParamsSchema, body: updateDeviceBodySchema }),
  patchDevice,
);
deviceRoutes.delete("/:id", validateRequest({ params: deviceIdParamsSchema }), removeDevice);
