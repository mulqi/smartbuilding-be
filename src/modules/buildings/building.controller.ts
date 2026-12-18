import { readPhoto } from "./photo.service";
import type { Request, Response } from "express";
import { prisma } from "../../config/prisma";
import { mqttIsConnected } from "../../config/mqtt";
import { AppError } from "../../middlewares/errorHandler";
import { getAuthenticatedUser } from "../../middlewares/auth";
import { getValidated } from "../../middlewares/validate";
import { sendSuccess } from "../../utils/apiResponse";
import {
  photoParams,
  buildingIdPathParamsSchema,
  createBuildingBodySchema,
  updateBuildingBodySchema,
} from "./building.schema";
import {
  createBuilding,
  deleteBuilding,
  getBuildingOverview,
  listBuildingPhotos,
  listBuildings,
  updateBuilding,
} from "./building.service";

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

export async function getBuildings(request: Request, response: Response): Promise<void> {
  sendSuccess(response, await listBuildings(getAuthenticatedUser(request)));
}

export async function getPhotos(request: Request, response: Response): Promise<void> {
  const { id } = getValidated<{ id: string }>(response, "params");
  response.set("Cache-Control", "private, no-store");
  const { cover } = getValidated<{ cover?: string }>(response, "query");
  sendSuccess(response, await listBuildingPhotos(id, getAuthenticatedUser(request), cover === "1"));
}

export async function postBuilding(_request: Request, response: Response): Promise<void> {
  const input = getValidated<ReturnType<typeof createBuildingBodySchema.parse>>(response, "body");
  sendSuccess(response, await createBuilding(input), 201);
}

export async function patchBuilding(request: Request, response: Response): Promise<void> {
  const { id } = getValidated<ReturnType<typeof buildingIdPathParamsSchema.parse>>(
    response,
    "params",
  );
  const input = getValidated<ReturnType<typeof updateBuildingBodySchema.parse>>(response, "body");
  sendSuccess(response, await updateBuilding(id, input, getAuthenticatedUser(request)));
}

export async function removeBuilding(_request: Request, response: Response): Promise<void> {
  const { id } = getValidated<ReturnType<typeof buildingIdPathParamsSchema.parse>>(
    response,
    "params",
  );
  await deleteBuilding(id);
  sendSuccess(response, { id });
}

export async function getOverview(request: Request, response: Response): Promise<void> {
  const { buildingId } = getValidated<{ buildingId: string }>(response, "params");
  const building = await getBuildingOverview(buildingId, getAuthenticatedUser(request));
  if (!building) throw new AppError("Building not found", 404, "BUILDING_NOT_FOUND");
  sendSuccess(response, building);
}

export async function getPhotoFile(request: Request, response: Response): Promise<void> {
  const { id, key } = getValidated<ReturnType<typeof photoParams.parse>>(response, "params");
  const bytes = await readPhoto(id, key, getAuthenticatedUser(request));
  response.vary("Authorization");
  response.set("Cache-Control", "private, max-age=300, must-revalidate");
  response.type("image/webp").send(bytes);
}
