import { Router } from "express";
import { authenticate } from "../../middlewares/auth";
import { validateRequest } from "../../middlewares/validate";
import { getHistory, getLogs, getSummary } from "./telemetry.controller";
import { historyQuerySchema, activityLogsQuerySchema, telemetrySummaryQuerySchema } from "./telemetry.schema";

export const telemetryRoutes = Router();

telemetryRoutes.use(authenticate);
telemetryRoutes.get("/history", validateRequest({ query: historyQuerySchema }), getHistory);
telemetryRoutes.get(
  "/summary",
  validateRequest({ query: telemetrySummaryQuerySchema }),
  getSummary,
);
telemetryRoutes.get("/logs", validateRequest({ query: activityLogsQuerySchema }), getLogs);
