import { DeviceState, TriggerSource, type Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { publishCommand } from "../../config/mqtt";
import { assertBuildingAccess, getBuildingScope } from "../../middlewares/auth";
import { AppError } from "../../middlewares/errorHandler";
import { emitDeviceUpdated } from "../../realtime/socket";
import type { AuthenticatedUser } from "../auth/auth.service";

type DeviceStateSource = "DASHBOARD" | "SCHEDULE" | "PHYSICAL_SWITCH" | "COMMAND_ACK";

export interface ToggleCommandResult {
  commandPublished: boolean;
  commandError?: { code: string; message: string };
}

const offlineControllerMessage = "Cannot control device while its controller module is offline.";

export async function listDevices(filters: {
  buildingId?: string | undefined;
  floor?: string | undefined;
  category?: "LIGHTING" | "HVAC" | "POWER_OUTLET" | "SECURITY" | "OTHER" | undefined;
}, user: AuthenticatedUser) {
  return prisma.device.findMany({
    where: {
      ...(filters.buildingId ? { buildingId: filters.buildingId } : {}),
      ...(filters.floor === undefined ? {} : { floor: filters.floor }),
      ...(filters.category ? { category: filters.category } : {}),
      ...getBuildingScope(user),
    },
    orderBy: [{ floor: "asc" }, { name: "asc" }],
    include: {
      node: { select: { id: true, name: true, hardwareUid: true, isOnline: true } },
    },
  });
}

export async function createDevice(input: {
  buildingId: string;
  nodeId: string;
  channel: number;
  name: string;
  roomZone: string;
  floor: string;
  category: "LIGHTING" | "HVAC" | "POWER_OUTLET" | "SECURITY" | "OTHER";
  ratedWatt: number;
}, user: AuthenticatedUser) {
  assertBuildingAccess(user, input.buildingId);
  const node = await prisma.controllerNode.findFirst({
    where: { id: input.nodeId, buildingId: input.buildingId },
  });
  if (!node || node.buildingId !== input.buildingId) {
    throw new AppError("Controller node was not found in the selected building", 404, "NODE_NOT_FOUND");
  }
  return prisma.$transaction(async (transaction) => {
    await appendBuildingFloor(transaction, input.buildingId, input.floor);
    return transaction.device.create({
      data: { ...input, floorNumber: node.floorNumber },
    });
  });
}

export async function updateDevice(
  id: string,
  input: {
    name?: string | undefined;
    roomZone?: string | undefined;
    floor?: string | undefined;
    category?: "LIGHTING" | "HVAC" | "POWER_OUTLET" | "SECURITY" | "OTHER" | undefined;
    ratedWatt?: number | undefined;
  },
  user: AuthenticatedUser,
) {
  return prisma.$transaction(async (transaction) => {
    const existing = await transaction.device.findFirst({
      where: { id, ...getBuildingScope(user) },
      select: { buildingId: true },
    });
    if (!existing) throw new AppError("Device not found", 404, "DEVICE_NOT_FOUND");
    if (input.floor !== undefined) {
      await appendBuildingFloor(transaction, existing.buildingId, input.floor);
    }

    return transaction.device.update({
      where: { id },
      data: {
        ...(input.name === undefined ? {} : { name: input.name }),
        ...(input.roomZone === undefined ? {} : { roomZone: input.roomZone }),
        ...(input.floor === undefined ? {} : { floor: input.floor }),
        ...(input.category === undefined ? {} : { category: input.category }),
        ...(input.ratedWatt === undefined ? {} : { ratedWatt: input.ratedWatt }),
      },
    });
  });
}

export async function deleteDevice(id: string, user: AuthenticatedUser): Promise<void> {
  const result = await prisma.device.deleteMany({
    where: { id, ...getBuildingScope(user) },
  });
  if (result.count === 0) throw new AppError("Device not found", 404, "DEVICE_NOT_FOUND");
}

export async function toggleDevice(
  id: string,
  state: DeviceState,
  source: "DASHBOARD" | "SCHEDULE" = "DASHBOARD",
  user?: AuthenticatedUser,
): Promise<ToggleCommandResult> {
  const device = await prisma.device.findFirst({
    where: { id, ...(user ? getBuildingScope(user) : {}) },
    include: { node: true, building: true },
  });
  if (!device) throw new AppError("Device not found", 404, "DEVICE_NOT_FOUND");
  if (!device.node.isOnline) {
    throw new AppError(offlineControllerMessage, 409, "CONTROLLER_OFFLINE");
  }

  await updateDeviceState(device.id, state, source);
  try {
    await publishCommand(device.building.code, device.node.hardwareUid, device.channel, state);
    return { commandPublished: true };
  } catch (error: unknown) {
    if (error instanceof AppError && ["MQTT_UNAVAILABLE", "MQTT_PUBLISH_FAILED"].includes(error.code)) {
      console.warn(`Device ${id} state was saved but MQTT command was not published`, error);
      return {
        commandPublished: false,
        commandError: { code: error.code, message: error.message },
      };
    }
    throw error;
  }
}

export async function toggleDevices(
  ids: string[],
  state: DeviceState,
  user: AuthenticatedUser,
): Promise<Array<{ id: string; state: DeviceState } & ToggleCommandResult>> {
  const accessibleDevices = await prisma.device.findMany({
    where: { id: { in: ids }, ...getBuildingScope(user) },
    select: { id: true, node: { select: { isOnline: true } } },
  });
  if (accessibleDevices.length !== ids.length) {
    throw new AppError("One or more devices were not found", 404, "DEVICE_NOT_FOUND");
  }
  if (accessibleDevices.some((device) => !device.node.isOnline)) {
    throw new AppError(offlineControllerMessage, 409, "CONTROLLER_OFFLINE");
  }

  return Promise.all(
    ids.map(async (id) => ({
      id,
      state,
      ...(await toggleDevice(id, state, "DASHBOARD", user)),
    })),
  );
}

async function appendBuildingFloor(
  transaction: Prisma.TransactionClient,
  buildingId: string,
  floor: string,
): Promise<void> {
  await transaction.$executeRaw`
    UPDATE "Building"
    SET "floors" = array_append("floors", ${floor})
    WHERE "id" = ${buildingId} AND NOT (${floor} = ANY("floors"))
  `;
}

export async function updateDeviceState(
  id: string,
  state: DeviceState,
  source: DeviceStateSource,
  reportedWatt?: number,
): Promise<void> {
  const existing = await prisma.device.findUnique({
    where: { id },
    include: { node: true },
  });
  if (!existing) throw new AppError("Device not found", 404, "DEVICE_NOT_FOUND");

  const currentWatt =
    state === DeviceState.OFF
      ? 0
      : reportedWatt ?? (existing.currentWatt > 0 ? existing.currentWatt : existing.ratedWatt);
  const now = new Date();
  const triggerSource: TriggerSource =
    source === "PHYSICAL_SWITCH"
      ? TriggerSource.PHYSICAL_SWITCH
      : source === "SCHEDULE"
        ? TriggerSource.SCHEDULE
        : TriggerSource.DASHBOARD;

  const updated = await prisma.$transaction(async (transaction) => {
    const device = await transaction.device.update({
      where: { id },
      data: { state, currentWatt, lastToggledAt: now },
    });
    if (source !== "COMMAND_ACK") {
      await transaction.activityLog.create({
        data: { deviceId: id, state, source: triggerSource },
      });
    }
    return device;
  });

  emitDeviceUpdated({
    deviceId: updated.id,
    buildingId: updated.buildingId,
    floorNumber: updated.floorNumber,
    state: updated.state,
    currentWatt: updated.currentWatt,
    lastToggledAt: updated.lastToggledAt,
    source: triggerSource,
  });
}

export async function handleReportedState(input: {
  buildingCode: string;
  hardwareUid: string;
  channel: number;
  state: DeviceState;
  watt?: number;
  physical: boolean;
}): Promise<boolean> {
  const device = await prisma.device.findFirst({
    where: {
      channel: input.channel,
      node: {
        hardwareUid: input.hardwareUid,
        building: { code: input.buildingCode },
      },
    },
  });
  if (!device) return false;

  await updateDeviceState(
    device.id,
    input.state,
    input.physical ? "PHYSICAL_SWITCH" : "COMMAND_ACK",
    input.watt,
  );
  return true;
}
