import type { Request, Response } from "express";
import { getAuthenticatedUser } from "../../middlewares/auth";
import { sendSuccess } from "../../utils/apiResponse";
import { getValidated } from "../../middlewares/validate";
import { historyQuerySchema, activityLogsQuerySchema, telemetrySummaryQuerySchema } from "./telemetry.schema";
import { getTelemetryHistory, getActivityLogs, getTelemetrySummary } from "./telemetry.service";

export async function getSummary(request: Request, response: Response): Promise<void> {
  const query = getValidated<ReturnType<typeof telemetrySummaryQuerySchema.parse>>(
    response,
    "query",
  );
  const data = await getTelemetrySummary(
    query.buildingId,
    query.hours,
    getAuthenticatedUser(request),
  );
  sendSuccess(response, data, 200, { hours: query.hours });
}

export async function getLogs(request: Request, response: Response): Promise<void> {
  const query = getValidated<ReturnType<typeof activityLogsQuerySchema.parse>>(response, "query");
  sendSuccess(
    response,
    await getActivityLogs(query.buildingId, query.limit, getAuthenticatedUser(request)),
  );
}

export async function getHistory(request: Request, response: Response): Promise<void> {
  const query = getValidated<ReturnType<typeof historyQuerySchema.parse>>(response, "query");
  sendSuccess(response, await getTelemetryHistory(
    query.buildingId, query.range, query.nodeId, getAuthenticatedUser(request),
  ));
}
