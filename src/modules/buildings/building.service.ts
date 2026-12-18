import { Role } from "@prisma/client";
import { AppError } from "../../middlewares/errorHandler";
import { emitBuildingFloors } from "../../realtime/socket";
import { prisma } from "../../config/prisma";
import { getBuildingScope, assertBuildingAccess } from "../../middlewares/auth";
import type { AuthenticatedUser } from "../auth/auth.service";

export async function createBuilding(input: {
  code: string;
  name: string;
  address?: string | null | undefined;
  timezone: string;
  floors?: string[] | undefined;
}) {
  return prisma.building.create({
    data: {
      code: input.code,
      name: input.name,
      timezone: input.timezone,
      ...(input.address === undefined ? {} : { address: input.address }),
      ...(input.floors === undefined ? {} : { floors: input.floors }),
    },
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

export async function updateBuilding(
  id: string,
  input: {
    code?: string | undefined;
    name?: string | undefined;
    address?: string | null | undefined;
    timezone?: string | undefined;
    floors?: string[] | undefined;
  },
  user: AuthenticatedUser,
) {
  assertBuildingAccess(user, id);
  const { floors } = input;
  const floorsOnly = floors !== undefined && Object.keys(input).length === 1;
  if (user.role !== Role.SUPER_ADMIN && !(user.role === Role.BUILDING_ADMIN && floorsOnly)) {
    throw new AppError("Only floor changes are allowed", 403, "FORBIDDEN");
  }

  const saved = await prisma.$transaction(async (tx) => {
    if (floorsOnly) {
      // The floor editor renames existing entries in place and appends new entries.
      const [current] = await tx.$queryRaw<{ floors: string[] }[]>`
        SELECT "floors" FROM "Building" WHERE "id" = ${id} FOR UPDATE
      `;
      if (!current) throw new AppError("Building not found", 404, "BUILDING_NOT_FOUND");
      if (floors.length < current.floors.length && user.role !== Role.SUPER_ADMIN) {
        throw new AppError("Floor removal requires a Garda admin", 403, "FORBIDDEN");
      }

      if (floors.length >= current.floors.length) {
        const changes = current.floors.flatMap((name, index) =>
          name === floors[index] ? [] : [[name, floors[index]]],
        );
        if (changes.length) {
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
      }
    }
    return tx.building.update({
      where: { id },
      data: {
        ...(input.code === undefined ? {} : { code: input.code }),
        ...(input.name === undefined ? {} : { name: input.name }),
        ...(input.address === undefined ? {} : { address: input.address }),
        ...(input.timezone === undefined ? {} : { timezone: input.timezone }),
        ...(floors === undefined ? {} : { floors }),
      },
    });
  });
  if (floors) emitBuildingFloors({ buildingId: id, floors: saved.floors });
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
