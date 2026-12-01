import type { Request, Response } from "express";
import { DeviceState } from "@prisma/client";
import { getAuthenticatedUser } from "../../middlewares/auth";
import { sendSuccess } from "../../utils/apiResponse";
import { getValidated } from "../../middlewares/validate";
import {
  bulkToggleDevicesBodySchema,
  createDeviceBodySchema,
  deviceIdParamsSchema,
  listDevicesQuerySchema,
  toggleDeviceBodySchema,
  updateDeviceBodySchema,
} from "./device.schema";
import {
  createDevice,
  deleteDevice,
  listDevices,
  toggleDevice,
  toggleDevices,
  updateDevice,
} from "./device.service";

export async function getDevices(request: Request, response: Response): Promise<void> {
  const filters = getValidated<ReturnType<typeof listDevicesQuerySchema.parse>>(response, "query");
  sendSuccess(response, await listDevices(filters, getAuthenticatedUser(request)));
}

export async function postDevice(request: Request, response: Response): Promise<void> {
  const input = getValidated<ReturnType<typeof createDeviceBodySchema.parse>>(response, "body");
  sendSuccess(response, await createDevice(input, getAuthenticatedUser(request)), 201);
}

export async function patchDevice(request: Request, response: Response): Promise<void> {
  const params = getValidated<ReturnType<typeof deviceIdParamsSchema.parse>>(response, "params");
  const input = getValidated<ReturnType<typeof updateDeviceBodySchema.parse>>(response, "body");
  sendSuccess(response, await updateDevice(params.id, input, getAuthenticatedUser(request)));
}

export async function patchDeviceToggle(request: Request, response: Response): Promise<void> {
  const params = getValidated<ReturnType<typeof deviceIdParamsSchema.parse>>(response, "params");
  const input = getValidated<ReturnType<typeof toggleDeviceBodySchema.parse>>(response, "body");
  const command = await toggleDevice(
    params.id,
    input.state as DeviceState,
    "DASHBOARD",
    getAuthenticatedUser(request),
  );
  sendSuccess(response, { id: params.id, state: input.state, ...command });
}

export async function postBulkDeviceToggle(request: Request, response: Response): Promise<void> {
  const input = getValidated<ReturnType<typeof bulkToggleDevicesBodySchema.parse>>(
    response,
    "body",
  );
  sendSuccess(
    response,
    await toggleDevices(input.deviceIds, input.state as DeviceState, getAuthenticatedUser(request)),
  );
}

export async function removeDevice(request: Request, response: Response): Promise<void> {
  const params = getValidated<ReturnType<typeof deviceIdParamsSchema.parse>>(response, "params");
  await deleteDevice(params.id, getAuthenticatedUser(request));
  sendSuccess(response, { id: params.id });
}
