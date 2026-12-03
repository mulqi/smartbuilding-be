import { z } from "zod";

const categorySchema = z.enum(["LIGHTING", "HVAC", "POWER_OUTLET", "SECURITY", "OTHER"]);
const stateSchema = z.enum(["ON", "OFF"]);

export const deviceIdParamsSchema = z.object({ id: z.string().min(1) });

export const listDevicesQuerySchema = z.object({
  buildingId: z.string().min(1).optional(),
  floor: z.string().trim().min(1).optional(),
  category: categorySchema.optional(),
});

export const createDeviceBodySchema = z.object({
  buildingId: z.string().min(1),
  nodeId: z.string().min(1),
  channel: z.number().int().min(1),
  name: z.string().trim().min(1).max(100),
  roomZone: z.string().trim().min(1).max(80),
  floor: z.string().trim().min(1).max(100),
  category: categorySchema,
  ratedWatt: z.number().finite().min(0),
});

export const updateDeviceBodySchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    roomZone: z.string().trim().min(1).max(80).optional(),
    floor: z.string().trim().min(1).max(100).optional(),
    floorNumber: z.number().int().min(0).max(32767).optional(),
    channel: z.number().int().min(1).optional(),
    category: categorySchema.optional(),
    ratedWatt: z.number().finite().min(0).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, "At least one field must be provided");

export const toggleDeviceBodySchema = z.object({ state: stateSchema });

export const bulkToggleDevicesBodySchema = z.object({
  deviceIds: z.array(z.string().min(1)).min(1).max(100).refine(
    (deviceIds) => new Set(deviceIds).size === deviceIds.length,
    "Device IDs must be unique",
  ),
  state: stateSchema,
});
