import { z } from "zod";

export const telemetrySummaryQuerySchema = z.object({
  buildingId: z.string().min(1),
  hours: z.coerce.number().int().min(1).max(720).default(24),
});

export const activityLogsQuerySchema = z.object({
  buildingId: z.string().min(1),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

export const historyQuerySchema = z.object({
  buildingId: z.string().min(1),
  range: z.enum(["15m", "1h"]),
  nodeId: z.string().min(1).optional(),
});

const metric = z.number().finite().nonnegative().nullable();
export const meterInputSchema = z.object({
  timestamp: z.iso.datetime({ offset: true }),
  powerW: metric, voltageV: metric, currentA: metric, frequencyHz: metric,
  powerFactor: z.number().min(0).max(1).nullable(),
  energyWh: metric, overPowerAlarm: z.boolean().nullable(),
});
export type MeterInput = z.infer<typeof meterInputSchema>;
