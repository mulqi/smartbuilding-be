import { Router } from "express";
import { authenticate } from "../../middlewares/auth";
import { validateRequest } from "../../middlewares/validate";
import { getLogs, getSummary } from "./telemetry.controller";
import { activityLogsQuerySchema, telemetrySummaryQuerySchema } from "./telemetry.schema";

export const telemetryRoutes = Router();

telemetryRoutes.use(authenticate);
telemetryRoutes.get(
  "/summary",
  validateRequest({ query: telemetrySummaryQuerySchema }),
  getSummary,
);
telemetryRoutes.get("/logs", validateRequest({ query: activityLogsQuerySchema }), getLogs);
