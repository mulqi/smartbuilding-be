import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/apiResponse";
import { getValidated } from "../../middlewares/validate";
import {
  createScheduleBodySchema,
  listSchedulesQuerySchema,
  scheduleIdParamsSchema,
  updateScheduleBodySchema,
} from "./schedule.schema";
import {
  createSchedule,
  deleteSchedule,
  listSchedules,
  updateSchedule,
} from "./schedule.service";

export async function getSchedules(_request: Request, response: Response): Promise<void> {
  const query = getValidated<ReturnType<typeof listSchedulesQuerySchema.parse>>(response, "query");
  sendSuccess(response, await listSchedules(query.buildingId));
}

export async function postSchedule(_request: Request, response: Response): Promise<void> {
  const input = getValidated<ReturnType<typeof createScheduleBodySchema.parse>>(response, "body");
  sendSuccess(response, await createSchedule(input), 201);
}

export async function patchSchedule(_request: Request, response: Response): Promise<void> {
  const params = getValidated<ReturnType<typeof scheduleIdParamsSchema.parse>>(response, "params");
  const input = getValidated<ReturnType<typeof updateScheduleBodySchema.parse>>(response, "body");
  sendSuccess(response, await updateSchedule(params.id, input));
}

export async function removeSchedule(_request: Request, response: Response): Promise<void> {
  const params = getValidated<ReturnType<typeof scheduleIdParamsSchema.parse>>(response, "params");
  await deleteSchedule(params.id);
  sendSuccess(response, { id: params.id });
}
