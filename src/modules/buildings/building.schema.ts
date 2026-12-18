import { z } from "zod";

const floorsSchema = z
  .array(z.string().trim().min(1).max(100))
  .min(1)
  .refine(
    (floors) => new Set(floors.map((name) => name.toLowerCase())).size === floors.length,
    "Floor names must be unique",
  );

const prefix = "data:image/webp;base64,";
const webp = z
  .string()
  .max(1_400_000)
  .startsWith(prefix)
  .refine((value) => {
    const bytes = Buffer.from(value.slice(prefix.length), "base64");
    return (
      bytes.length >= 20 &&
      bytes.toString("ascii", 0, 4) === "RIFF" &&
      bytes.readUInt32LE(4) === bytes.length - 8 &&
      bytes.toString("ascii", 8, 12) === "WEBP" &&
      ["VP8 ", "VP8L", "VP8X"].includes(bytes.toString("ascii", 12, 16))
    );
  }, "Invalid WebP image");

const photosSchema = z
  .array(
    z.strictObject({
      floor: z.string().max(100),
      data: webp.nullable(),
    }),
  )
  .min(1);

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
