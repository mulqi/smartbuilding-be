import { z } from "zod";
import { photoChanges as photosSchema } from "./photo.validation";
import { photoKey } from "../../storage/photos";

const floorName = z.string().trim().min(1).max(100);
const floorsSchema = z
  .array(floorName)
  .min(1)
  .refine(
    (floors) => new Set(floors.map((name) => name.toLowerCase())).size === floors.length,
    "Floor names must be unique",
  );

const timezoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(50)
  .refine(isValidTimezone, "Timezone must be a valid IANA timezone identifier");

export const buildingIdParamsSchema = z.object({
  buildingId: z.string().min(1),
});

export const buildingIdPathParamsSchema = z.object({
  id: z.string().min(1),
});

export const createBuildingBodySchema = z.object({
  code: z
    .string()
    .trim()
    .min(1)
    .max(32)
    .regex(/^[A-Za-z0-9._-]+$/),
  name: z.string().trim().min(1).max(100),
  address: z.string().trim().max(255).nullable().optional(),
  timezone: timezoneSchema.default("Asia/Jakarta"),
  floors: floorsSchema.optional(),
  photos: photosSchema.optional(),
});

export const updateBuildingBodySchema = z
  .strictObject({
    code: z
      .string()
      .trim()
      .min(1)
      .max(32)
      .regex(/^[A-Za-z0-9._-]+$/)
      .optional(),
    name: z.string().trim().min(1).max(100).optional(),
    address: z.string().trim().max(255).nullable().optional(),
    timezone: timezoneSchema.optional(),
    floors: floorsSchema.optional(),
    removedFloors: floorsSchema.optional(),
    moveToFloor: floorName.optional(),
    photos: photosSchema.optional(),
    expectedUpdatedAt: z.iso.datetime().optional(),
  })
  .refine(
    (input) => Object.keys(input).some((key) => key !== "expectedUpdatedAt"),
    "Provide at least one building field",
  );

function isValidTimezone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
    return true;
  } catch (error: unknown) {
    if (error instanceof RangeError) return false;
    throw error;
  }
}

export const photoParams = buildingIdPathParamsSchema.extend({ key: photoKey });
export const photoQuery = z.object({ cover: z.enum(["0", "1"]).optional() });
