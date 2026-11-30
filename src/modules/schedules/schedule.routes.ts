import { Router } from "express";
import { authenticate } from "../../middlewares/auth";
import { validateRequest } from "../../middlewares/validate";
import {
  getSchedules,
  patchSchedule,
  postSchedule,
  removeSchedule,
} from "./schedule.controller";
import {
  createScheduleBodySchema,
  listSchedulesQuerySchema,
  scheduleIdParamsSchema,
  updateScheduleBodySchema,
} from "./schedule.schema";

export const scheduleRoutes = Router();

scheduleRoutes.use(authenticate);
scheduleRoutes.get("/", validateRequest({ query: listSchedulesQuerySchema }), getSchedules);
scheduleRoutes.post("/", validateRequest({ body: createScheduleBodySchema }), postSchedule);
scheduleRoutes.patch(
  "/:id",
  validateRequest({ params: scheduleIdParamsSchema, body: updateScheduleBodySchema }),
  patchSchedule,
);
scheduleRoutes.delete("/:id", validateRequest({ params: scheduleIdParamsSchema }), removeSchedule);
