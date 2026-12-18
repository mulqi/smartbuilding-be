import { Role, type Prisma } from "@prisma/client";
import { AppError } from "../../middlewares/errorHandler";
import { emitBuildingUpdated } from "../../realtime/socket";
import { prisma } from "../../config/prisma";
import { getBuildingScope, assertBuildingAccess } from "../../middlewares/auth";
import type { AuthenticatedUser } from "../auth/auth.service";

import type { createBuildingBodySchema, updateBuildingBodySchema } from "./building.schema";

type CreateInput = ReturnType<typeof createBuildingBodySchema.parse>;
type UpdateInput = ReturnType<typeof updateBuildingBodySchema.parse>;

export async function listBuildingPhotos(id: string, user: AuthenticatedUser, cover = false) {
  assertBuildingAccess(user, id);
  const rows = await prisma.buildingPhoto.findMany({
    where: { buildingId: id, ...(cover ? { floor: "" } : {}) },
  });
  return Object.fromEntries(
    rows.map(({ floor, image }) => [
      floor,
      "data:image/webp;base64," + Buffer.from(image).toString("base64"),
    ]),
  );
}

async function savePhotos(
  tx: Prisma.TransactionClient,
  buildingId: string,
  floors: string[],
  changes: CreateInput["photos"],
) {
  if (!changes) return;
  for (const { floor, data } of changes) {
    if (floor && !floors.includes(floor)) throw new AppError("Unknown floor", 400, "INVALID_FLOOR");
    if (data === null) {
      await tx.buildingPhoto.deleteMany({ where: { buildingId, floor } });
    } else {
      const image = Buffer.from(data.slice(data.indexOf(",") + 1), "base64");
      await tx.buildingPhoto.upsert({
        where: { buildingId_floor: { buildingId, floor } },
        create: { buildingId, floor, image },
        update: { image },
      });
    }
  }
}

export async function createBuilding(input: CreateInput) {
  return prisma.$transaction(async (tx) => {
    const saved = await tx.building.create({
      data: {
        code: input.code,
        name: input.name,
        timezone: input.timezone,
        address: input.address ?? null,
        ...(input.floors === undefined ? {} : { floors: input.floors }),
      },
    });
    await savePhotos(tx, saved.id, saved.floors, input.photos);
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

async function syncFloors(
  tx: Prisma.TransactionClient,
  id: string,
  previous: string[],
  floors: string[],
  removed: string[],
) {
  const retained = previous.filter((name) => !removed.includes(name));
  if (retained.length + removed.length !== previous.length || floors.length < retained.length) {
    throw new AppError("Invalid floor selection", 400, "INVALID_FLOOR");
  }
  if (removed.length) {
    const where = { buildingId: id, floor: { in: removed } };
    if ((await tx.device.count({ where })) || (await tx.controllerNode.count({ where }))) {
      throw new AppError("Floor is in use", 409, "FLOOR_IN_USE");
    }
    await tx.buildingPhoto.deleteMany({ where });
  }
  const changes = retained.flatMap((name, i) =>
    name === floors[i] ? [] : ([[name, floors[i]!]] as const),
  );
  if (!changes.length) return;
  const targets = new Map(changes);
  const where = { buildingId: id, floor: { in: [...targets.keys()] } };
  const photos = await tx.buildingPhoto.findMany({ where });
  if (photos.length) {
    await tx.buildingPhoto.deleteMany({ where });
    await tx.buildingPhoto.createMany({
      data: photos.map((photo) => ({ ...photo, floor: targets.get(photo.floor)! })),
    });
  }
  // One update per table handles simultaneous swaps without renaming a row twice.
  const mapping = JSON.stringify(Object.fromEntries(changes));
  await tx.$executeRaw`
    UPDATE "ControllerNode" SET "floor" = labels.value, "updatedAt" = NOW()
    FROM jsonb_each_text(${mapping}::jsonb) AS labels
    WHERE "buildingId" = ${id} AND "floor" = labels.key
  `;
  await tx.$executeRaw`
    UPDATE "Device" SET "floor" = labels.value, "updatedAt" = NOW()
    FROM jsonb_each_text(${mapping}::jsonb) AS labels
    WHERE "buildingId" = ${id} AND "floor" = labels.key
  `;
}

export async function updateBuilding(id: string, input: UpdateInput, user: AuthenticatedUser) {
  assertBuildingAccess(user, id);
  const { floors, photos, expectedUpdatedAt, removedFloors } = input;
  const garda = user.role === Role.SUPER_ADMIN;
  const allowed = ["name", "photos", "floors", "expectedUpdatedAt"];
  if (
    !garda &&
    (user.role !== Role.BUILDING_ADMIN || Object.keys(input).some((key) => !allowed.includes(key)))
  ) {
    throw new AppError("Building access denied", 403, "FORBIDDEN");
  }
  if (removedFloors && !floors) throw new AppError("Missing floors", 400, "INVALID_FLOOR");

  const saved = await prisma.$transaction(async (tx) => {
    const [current] = await tx.$queryRaw<{ floors: string[]; updatedAt: Date }[]>`
      SELECT "floors", "updatedAt" FROM "Building" WHERE "id" = ${id} FOR UPDATE
    `;
    if (!current) throw new AppError("Building not found", 404, "BUILDING_NOT_FOUND");
    if (expectedUpdatedAt && current.updatedAt.toISOString() !== expectedUpdatedAt) {
      throw new AppError("Building changed", 409, "BUILDING_CHANGED");
    }
    if (floors) {
      if (!garda && floors.length < current.floors.length) {
        throw new AppError("Floor removal requires a Garda admin", 403, "FORBIDDEN");
      }
      const removed =
        removedFloors ??
        (floors.length < current.floors.length
          ? current.floors.filter((name) => !floors.includes(name))
          : []);
      await syncFloors(tx, id, current.floors, floors, removed);
    }
    await savePhotos(tx, id, floors ?? current.floors, photos);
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
  await prisma.building.delete({ where: { id } });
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
