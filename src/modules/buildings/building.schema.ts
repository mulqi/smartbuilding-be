import { z } from "zod";

export const buildingIdParamsSchema = z.object({
  buildingId: z.string().min(1),
});

export const createBuildingBodySchema = z.object({
  code: z.string().trim().min(1).max(32).regex(/^[A-Za-z0-9._-]+$/),
  name: z.string().trim().min(1).max(100),
  address: z.string().trim().max(255).nullable().optional(),
  timezone: z.string().trim().min(1).max(50).default("Asia/Jakarta"),
});
