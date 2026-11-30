import { z } from "zod";

export const telemetrySummaryQuerySchema = z.object({
  buildingId: z.string().min(1),
  hours: z.coerce.number().int().min(1).max(720).default(24),
});

export const activityLogsQuerySchema = z.object({
  buildingId: z.string().min(1),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});
