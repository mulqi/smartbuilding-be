import type { Request, Response } from "express";
import { prisma } from "../../config/prisma";
import { mqttIsConnected } from "../../config/mqtt";
import { AppError } from "../../middlewares/errorHandler";
import { getValidated } from "../../middlewares/validate";
import { sendSuccess } from "../../utils/apiResponse";
import { createBuildingBodySchema } from "./building.schema";
import { createBuilding, getBuildingOverview, listBuildings } from "./building.service";

export async function health(_request: Request, response: Response): Promise<void> {
  const database = await Promise.allSettled([prisma.$queryRaw`SELECT 1`]);
  const databaseConnected = database[0]?.status === "fulfilled";

  if (!databaseConnected) {
    console.error("Health check: PostgreSQL is unavailable", database[0]?.status === "rejected" ? database[0].reason : undefined);
  }

  sendSuccess(response, {
    uptimeSeconds: process.uptime(),
    postgres: { connected: databaseConnected },
    mqtt: { connected: mqttIsConnected() },
  });
}

export async function getBuildings(_request: Request, response: Response): Promise<void> {
  sendSuccess(response, await listBuildings());
}

export async function postBuilding(_request: Request, response: Response): Promise<void> {
  const input = getValidated<ReturnType<typeof createBuildingBodySchema.parse>>(response, "body");
  sendSuccess(response, await createBuilding(input), 201);
}

export async function getOverview(_request: Request, response: Response): Promise<void> {
  const { buildingId } = getValidated<{ buildingId: string }>(response, "params");
  const building = await getBuildingOverview(buildingId);
  if (!building) throw new AppError("Building not found", 404, "BUILDING_NOT_FOUND");
  sendSuccess(response, building);
}
