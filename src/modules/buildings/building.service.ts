import { Role } from "@prisma/client";
import { AppError } from "../../middlewares/errorHandler";
import { emitBuildingUpdated } from "../../realtime/socket";
import { prisma } from "../../config/prisma";
import { getBuildingScope, assertBuildingAccess } from "../../middlewares/auth";
import type { AuthenticatedUser } from "../auth/auth.service";

import type { createBuildingBodySchema, updateBuildingBodySchema } from "./building.schema";
import { syncFloors } from "./floor.service";
import { withPhotos } from "./photo.service";

export { listBuildingPhotos } from "./photo.service";

type CreateInput = ReturnType<typeof createBuildingBodySchema.parse>;
type UpdateInput = ReturnType<typeof updateBuildingBodySchema.parse>;

export async function createBuilding(input: CreateInput) {
  return withPhotos(input.photos, async (tx, savePhotos) => {
    const saved = await tx.building.create({
      data: {
        code: input.code,
        name: input.name,
        timezone: input.timezone,
        address: input.address ?? null,
        ...(input.floors === undefined ? {} : { floors: input.floors }),
      },
    });
    await savePhotos(saved.id, saved.floors);
    return saved;
  });
}

export async function listBuildings(user: AuthenticatedUser) {
  const scope = getBuildingScope(user);
  return prisma.building.findMany({
    where: scope.buildingId === undefined ? {} : { id: scope.buildingId },
    orderBy: { name: "asc" },
    include: { _count: { select: { nodes: true, devices: true } } },
  });
}

export async function updateBuilding(id: string, input: UpdateInput, user: AuthenticatedUser) {
  assertBuildingAccess(user, id);
  const { floors, photos, expectedUpdatedAt, removedFloors, moveToFloor } = input;
  const garda = user.role === Role.SUPER_ADMIN;
  const allowed = ["name", "photos", "floors", "removedFloors", "expectedUpdatedAt"];
  if (
    !garda &&
    (user.role !== Role.BUILDING_ADMIN || Object.keys(input).some((key) => !allowed.includes(key)))
  ) {
    throw new AppError("Building access denied", 403, "FORBIDDEN");
  }
  if ((removedFloors && !floors) || (moveToFloor !== undefined && !removedFloors?.length)) {
    throw new AppError("Removal requires floors and removedFloors", 400, "INVALID_FLOOR");
  }

  const saved = await withPhotos(photos, async (tx, savePhotos, retired) => {
    const [current] = await tx.$queryRaw<{ floors: string[]; updatedAt: Date }[]>`
      SELECT "floors", "updatedAt" FROM "Building" WHERE "id" = ${id} FOR UPDATE
    `;
    if (!current) throw new AppError("Building not found", 404, "BUILDING_NOT_FOUND");
    if (expectedUpdatedAt && current.updatedAt.toISOString() !== expectedUpdatedAt) {
      throw new AppError("Building changed", 409, "BUILDING_CHANGED");
    }
    if (floors) {
      if (!garda && !removedFloors && floors.length < current.floors.length) {
        throw new AppError("Specify removedFloors to remove floors", 403, "FORBIDDEN");
      }
      const removed =
        removedFloors ??
        (floors.length < current.floors.length
          ? current.floors.filter((name) => !floors.includes(name))
          : []);
      await syncFloors(tx, id, current.floors, floors, removed, retired, moveToFloor);
    }
    await savePhotos(id, floors ?? current.floors);
    return tx.building.update({
      where: { id },
      data: {
        updatedAt: new Date(),
        ...(input.code === undefined ? {} : { code: input.code }),
        ...(input.name === undefined ? {} : { name: input.name }),
        ...(input.address === undefined ? {} : { address: input.address }),
        ...(input.timezone === undefined ? {} : { timezone: input.timezone }),
        ...(floors === undefined ? {} : { floors }),
      },
    });
  });
  emitBuildingUpdated({ buildingId: id, building: saved });
  return saved;
}

export async function deleteBuilding(id: string): Promise<void> {
  await withPhotos(undefined, async (tx, _save, retired) => {
    await tx.$queryRaw`SELECT "id" FROM "Building" WHERE "id" = ${id} FOR UPDATE`;
    const photos = await tx.buildingPhoto.findMany({ where: { buildingId: id } });
    retired.push(...photos.map(({ path }) => path));
    await tx.building.delete({ where: { id } });
  });
}

export async function getBuildingOverview(buildingId: string, user: AuthenticatedUser) {
  assertBuildingAccess(user, buildingId);
  const building = await prisma.building.findUnique({
    where: { id: buildingId },
    include: {
      nodes: { select: { id: true, isOnline: true } },
      devices: {
        orderBy: [{ floor: "asc" }, { name: "asc" }],
        include: {
          node: {
            select: { id: true, name: true, hardwareUid: true, isOnline: true },
          },
        },
      },
    },
  });

  if (!building) return null;

  const devicesByFloor = new Map<string, typeof building.devices>();
  for (const device of building.devices) {
    const floorDevices = devicesByFloor.get(device.floor) ?? [];
    floorDevices.push(device);
    devicesByFloor.set(device.floor, floorDevices);
  }

  return {
    ...building,
    summary: {
      totalDevices: building.devices.length,
      activeDevices: building.devices.filter((device) => device.state === "ON").length,
      onlineNodes: building.nodes.filter((node) => node.isOnline).length,
      totalCurrentWatts: building.devices.reduce((total, device) => total + device.currentWatt, 0),
    },
    floors: [...devicesByFloor.entries()]
      .sort(([firstFloor, firstDevices], [secondFloor, secondDevices]) => {
        const floorNumberDifference =
          (firstDevices[0]?.floorNumber ?? 0) - (secondDevices[0]?.floorNumber ?? 0);
        return floorNumberDifference || firstFloor.localeCompare(secondFloor);
      })
      .map(([floor, devices]) => ({
        floor,
        floorNumber: devices[0]?.floorNumber ?? 0,
        devices,
      })),
  };
}
