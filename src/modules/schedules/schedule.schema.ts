import { z } from "zod";

const stateSchema = z.enum(["ON", "OFF"]);
const timeOfDaySchema = z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/);
const daysOfWeekSchema = z
  .array(z.number().int().min(0).max(6))
  .min(1)
  .max(7)
  .refine((days) => new Set(days).size === days.length, "Days must be unique");

export const scheduleIdParamsSchema = z.object({ id: z.string().min(1) });

export const listSchedulesQuerySchema = z.object({
  buildingId: z.string().min(1),
});

export const createScheduleBodySchema = z.object({
  deviceId: z.string().min(1),
  name: z.string().trim().min(1).max(80),
  actionState: stateSchema,
  timeOfDay: timeOfDaySchema,
  daysOfWeek: daysOfWeekSchema,
  isEnabled: z.boolean().default(true),
});

export const updateScheduleBodySchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    actionState: stateSchema.optional(),
    timeOfDay: timeOfDaySchema.optional(),
    daysOfWeek: daysOfWeekSchema.optional(),
    isEnabled: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, "At least one field must be provided");
