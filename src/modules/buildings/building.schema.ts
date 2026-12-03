import { z } from "zod";

const floorsSchema = z
  .array(z.string().trim().min(1).max(100))
  .min(1)
  .transform((floors) => [...new Set(floors)]);

export const buildingIdParamsSchema = z.object({
  buildingId: z.string().min(1),
});

export const buildingIdPathParamsSchema = z.object({
  id: z.string().min(1),
});

export const createBuildingBodySchema = z.object({
  code: z.string().trim().min(1).max(32).regex(/^[A-Za-z0-9._-]+$/),
  name: z.string().trim().min(1).max(100),
  address: z.string().trim().max(255).nullable().optional(),
  timezone: z.string().trim().min(1).max(50).default("Asia/Jakarta"),
  floors: floorsSchema.optional(),
});

export const updateBuildingBodySchema = z
  .object({
    code: z.string().trim().min(1).max(32).regex(/^[A-Za-z0-9._-]+$/).optional(),
    name: z.string().trim().min(1).max(100).optional(),
    address: z.string().trim().max(255).nullable().optional(),
    timezone: z.string().trim().min(1).max(50).optional(),
    floors: floorsSchema.optional(),
  })
  .refine((input) => Object.keys(input).length > 0, "Provide at least one building field");
