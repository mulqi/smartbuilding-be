import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/apiResponse";
import { getValidated } from "../../middlewares/validate";
import { activityLogsQuerySchema, telemetrySummaryQuerySchema } from "./telemetry.schema";
import { getActivityLogs, getTelemetrySummary } from "./telemetry.service";

export async function getSummary(_request: Request, response: Response): Promise<void> {
  const query = getValidated<ReturnType<typeof telemetrySummaryQuerySchema.parse>>(
    response,
    "query",
  );
  const data = await getTelemetrySummary(query.buildingId, query.hours);
  sendSuccess(response, data, 200, { hours: query.hours });
}

export async function getLogs(_request: Request, response: Response): Promise<void> {
  const query = getValidated<ReturnType<typeof activityLogsQuerySchema.parse>>(response, "query");
  sendSuccess(response, await getActivityLogs(query.buildingId, query.limit));
}
