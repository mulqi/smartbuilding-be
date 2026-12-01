import type { Request, Response } from "express";
import { getAuthenticatedUser } from "../../middlewares/auth";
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

export async function getSchedules(request: Request, response: Response): Promise<void> {
  const query = getValidated<ReturnType<typeof listSchedulesQuerySchema.parse>>(response, "query");
  sendSuccess(response, await listSchedules(query.buildingId, getAuthenticatedUser(request)));
}

export async function postSchedule(request: Request, response: Response): Promise<void> {
  const input = getValidated<ReturnType<typeof createScheduleBodySchema.parse>>(response, "body");
  sendSuccess(response, await createSchedule(input, getAuthenticatedUser(request)), 201);
}

export async function patchSchedule(request: Request, response: Response): Promise<void> {
  const params = getValidated<ReturnType<typeof scheduleIdParamsSchema.parse>>(response, "params");
  const input = getValidated<ReturnType<typeof updateScheduleBodySchema.parse>>(response, "body");
  sendSuccess(response, await updateSchedule(params.id, input, getAuthenticatedUser(request)));
}

export async function removeSchedule(request: Request, response: Response): Promise<void> {
  const params = getValidated<ReturnType<typeof scheduleIdParamsSchema.parse>>(response, "params");
  await deleteSchedule(params.id, getAuthenticatedUser(request));
  sendSuccess(response, { id: params.id });
}
