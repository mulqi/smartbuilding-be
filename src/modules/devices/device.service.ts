import { randomUUID } from "node:crypto";
import type { Device, DeviceState, Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { publishCommand } from "../../config/mqtt";
import { assertBuildingAccess, getBuildingScope } from "../../middlewares/auth";
import { AppError } from "../../middlewares/errorHandler";
import { emitDeviceUpdated } from "../../realtime/socket";
import type { AuthenticatedUser } from "../auth/auth.service";

import { commandResult, COMMAND_TIMEOUT_MS, deviceDto } from "./device.dto";

const nodeSelect = { id: true, name: true, hardwareUid: true, isOnline: true, totalPorts: true };
const offlineControllerMessage = "Cannot control device while its controller module is offline.";

export async function listDevices(filters: {
  buildingId?: string | undefined;
  floor?: string | undefined;
  category?: "LIGHTING" | "HVAC" | "POWER_OUTLET" | "SECURITY" | "OTHER" | undefined;
}, user: AuthenticatedUser) {
  const devices = await prisma.device.findMany({
    where: {
      ...(filters.buildingId ? { buildingId: filters.buildingId } : {}),
      ...(filters.floor === undefined ? {} : { floor: filters.floor }),
      ...(filters.category ? { category: filters.category } : {}),
      ...getBuildingScope(user),
    },
    orderBy: [{ floor: "asc" }, { name: "asc" }],
    include: {
      node: { select: nodeSelect },
    },
  });
  return devices.map(deviceDto);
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
  return prisma.$transaction(async (transaction) => {
    await lockControllerNode(transaction, input.nodeId);
    const node = await transaction.controllerNode.findFirst({
      where: { id: input.nodeId, buildingId: input.buildingId },
    });
    if (!node || node.buildingId !== input.buildingId) {
      throw new AppError("Controller node was not found in the selected building", 404, "NODE_NOT_FOUND");
    }
    await assertChannelAvailable(transaction, node.id, input.channel, node.totalPorts);
    const floorNumber = parseNumericFloor(input.floor) ?? node.floorNumber;
    await appendBuildingFloor(transaction, input.buildingId, input.floor);
    return transaction.device.create({
      include: { node: { select: nodeSelect } },
      data: { ...input, floorNumber },
    }).then(deviceDto);
  });
}

export async function updateDevice(
  id: string,
  input: {
    name?: string | undefined;
    roomZone?: string | undefined;
    floor?: string | undefined;
    floorNumber?: number | undefined;
    channel?: number | undefined;
    category?: "LIGHTING" | "HVAC" | "POWER_OUTLET" | "SECURITY" | "OTHER" | undefined;
    ratedWatt?: number | undefined;
  },
  user: AuthenticatedUser,
) {
  return prisma.$transaction(async (transaction) => {
    const existing = await transaction.device.findFirst({
      where: { id, ...getBuildingScope(user) },
      select: { buildingId: true, nodeId: true },
    });
    if (!existing) throw new AppError("Device not found", 404, "DEVICE_NOT_FOUND");
    const parsedFloorNumber =
      input.floor === undefined ? undefined : parseNumericFloor(input.floor);
    if (
      input.floorNumber !== undefined &&
      parsedFloorNumber !== undefined &&
      input.floorNumber !== parsedFloorNumber
    ) {
      throw new AppError(
        "floorNumber must match the number in the floor label.",
        400,
        "FLOOR_NUMBER_MISMATCH",
      );
    }
    const floor =
      input.floor ??
      (input.floorNumber === undefined ? undefined : `Floor ${input.floorNumber}`);
    const floorNumber = input.floorNumber ?? parsedFloorNumber;
    if (input.channel !== undefined) {
      await lockControllerNode(transaction, existing.nodeId);
      const node = await transaction.controllerNode.findUnique({
        where: { id: existing.nodeId },
        select: { totalPorts: true },
      });
      if (!node) throw new AppError("Controller node was not found", 404, "NODE_NOT_FOUND");
      await assertChannelAvailable(transaction, existing.nodeId, input.channel, node.totalPorts, id);
    }
    if (floor !== undefined) {
      await appendBuildingFloor(transaction, existing.buildingId, floor);
    }

    return transaction.device.update({
      include: { node: { select: nodeSelect } },
      where: { id },
      data: {
        ...(input.name === undefined ? {} : { name: input.name }),
        ...(input.roomZone === undefined ? {} : { roomZone: input.roomZone }),
        ...(floor === undefined ? {} : { floor }),
        ...(floorNumber === undefined ? {} : { floorNumber }),
        ...(input.channel === undefined ? {} : { channel: input.channel }),
        ...(input.category === undefined ? {} : { category: input.category }),
        ...(input.ratedWatt === undefined ? {} : { ratedWatt: input.ratedWatt }),
      },
    }).then(deviceDto);
  });
}

export async function deleteDevice(id: string, user: AuthenticatedUser): Promise<void> {
  const result = await prisma.device.deleteMany({
    where: { id, ...getBuildingScope(user) },
  });
  if (result.count === 0) throw new AppError("Device not found", 404, "DEVICE_NOT_FOUND");
}

function broadcast(device: Device, source: string) {
  const { id, ...fields } = deviceDto(device);
  // A command outcome without a report must not replay an older relay sample.
  const noReport = device.commandStatus !== "acked" && device.commandStatus !== "idle" &&
    (!device.lastReportedAt || (device.lastCommandAt && device.lastReportedAt < device.lastCommandAt));
  emitDeviceUpdated({
    ...fields, deviceId: id, source,
    ...(noReport ? { lastReportedAt: null, lastToggledAt: null, reportedState: null } : {}),
  });
}

export async function expireCommands(now = new Date()) {
  const expired = await prisma.device.updateManyAndReturn({
    where: { commandStatus: "pending", lastCommandAt: { lte: new Date(+now - COMMAND_TIMEOUT_MS) } },
    data: { commandStatus: "timeout", errorMessage: "No relay acknowledgement within 5 seconds" },
  });
  for (const device of expired) broadcast(device, device.commandSource ?? "SYSTEM_FAILSAFE");
}

export async function toggleDevice(
  id: string, state: DeviceState, source: "DASHBOARD" | "SCHEDULE" = "DASHBOARD",
  user?: AuthenticatedUser,
) {
  const device = await prisma.device.findFirst({
    where: { id, ...(user ? getBuildingScope(user) : {}) },
    include: { node: true, building: true },
  });
  if (!device) throw new AppError("Device not found", 404, "DEVICE_NOT_FOUND");
  if (!device.node.isOnline) throw new AppError(offlineControllerMessage, 409, "CONTROLLER_OFFLINE");

  const correlationId = randomUUID();
  const lastCommandAt = new Date();
  const [pending] = await prisma.device.updateManyAndReturn({
    where: { id, commandStatus: { not: "pending" }, channel: device.channel },
    data: { state, commandStatus: "pending", correlationId, lastCommandAt, commandSource: source, errorMessage: null },
  });
  if (!pending) throw new AppError("Device is busy", 409, "COMMAND_PENDING");
  broadcast(pending, source);
  try {
    await publishCommand(device.building.code, device.node.hardwareUid, device.channel, state,
      correlationId, lastCommandAt, new Date(+lastCommandAt + COMMAND_TIMEOUT_MS));
    return commandResult(pending, true);
  } catch (error) {
    const timeout = error instanceof AppError && error.code === "MQTT_TIMEOUT";
    const [failed] = await prisma.device.updateManyAndReturn({
      where: { id, correlationId, commandStatus: "pending" },
      data: { commandStatus: timeout ? "timeout" : "failed", errorMessage: error instanceof AppError ? error.message : "MQTT publish failed" },
    });
    if (failed) {
      broadcast(failed, source);
      return commandResult(failed, false);
    }
    const resolved = await prisma.device.findUniqueOrThrow({ where: { correlationId } });
    return commandResult(resolved, resolved.commandStatus === "acked");
  }
}

export async function toggleDevices(
  ids: string[],
  state: DeviceState,
  user: AuthenticatedUser,
) {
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

  return Promise.all(ids.map((id) => toggleDevice(id, state, "DASHBOARD", user)));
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

function parseNumericFloor(floor: string): number | undefined {
  const match = /^floor\s+(\d+)$/i.exec(floor.trim());
  if (!match) return undefined;
  const floorNumber = Number(match[1]);
  return Number.isSafeInteger(floorNumber) && floorNumber <= 32767 ? floorNumber : undefined;
}

async function assertChannelAvailable(
  transaction: Prisma.TransactionClient,
  nodeId: string,
  channel: number,
  totalPorts: number,
  excludeDeviceId?: string,
): Promise<void> {
  if (channel > totalPorts) {
    throw new AppError(
      `Channel must be between 1 and ${totalPorts} for this controller module.`,
      400,
      "CHANNEL_OUT_OF_RANGE",
    );
  }

  const existingDevice = await transaction.device.findFirst({
    where: {
      nodeId,
      channel,
      ...(excludeDeviceId === undefined ? {} : { id: { not: excludeDeviceId } }),
    },
    select: { id: true },
  });
  if (existingDevice) {
    throw new AppError(
      `Channel ${channel} is already assigned to another device on this controller module.`,
      400,
      "CHANNEL_ALREADY_ASSIGNED",
    );
  }
}

async function lockControllerNode(
  transaction: Prisma.TransactionClient,
  nodeId: string,
): Promise<void> {
  const lockedNodes = await transaction.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "ControllerNode" WHERE "id" = ${nodeId} FOR UPDATE
  `;
  if (lockedNodes.length === 0) {
    throw new AppError("Controller node was not found", 404, "NODE_NOT_FOUND");
  }
}

export async function handleReportedState(input: {
  buildingCode: string;
  hardwareUid: string;
  channel: number;
  state: DeviceState;
  source: "COMMAND_ACK" | "PHYSICAL_SWITCH" | "BOOT_SYNC" | "RECONNECT_SYNC";
  correlationId: string | null;
  timestamp: string;
}): Promise<boolean> {
  const at = new Date(input.timestamp);
  const now = Date.now();
  if (+at > now + 5000) return false;
  const ack = input.source === "COMMAND_ACK";
  const updated = await prisma.$transaction(async (tx) => {
    const device = await tx.device.findFirst({
      where: { channel: input.channel, node: {
        hardwareUid: input.hardwareUid, building: { code: input.buildingCode },
      } },
    });
    if (!device || (device.lastReportedAt && at <= device.lastReportedAt)) return;
    const pending = device.commandStatus === "pending";
    if (device.lastCommandAt && at < device.lastCommandAt) return;
    if (ack && (!pending || !input.correlationId || input.correlationId !== device.correlationId ||
        !device.lastCommandAt || now >= +device.lastCommandAt + COMMAND_TIMEOUT_MS)) return;

    const reportedState = input.state === "ON";
    const changed = device.reportedState !== reportedState;
    const source = ack ? device.commandSource ?? "DASHBOARD" :
      input.source === "PHYSICAL_SWITCH" ? "PHYSICAL_SWITCH" : "SYSTEM_FAILSAFE";
    const matches = device.state === input.state;
    const [row] = await tx.device.updateManyAndReturn({
      where: { id: device.id, commandStatus: device.commandStatus, correlationId: device.correlationId,
        lastReportedAt: device.lastReportedAt, channel: input.channel },
      data: {
        reportedState, reportSource: "mqtt", lastReportedAt: at,
        ...(changed ? { lastToggledAt: at, currentWatt: null, wattSource: "none" } : {}),
        ...(pending ? {
          commandStatus: ack && matches ? "acked" : "failed",
          errorMessage: !ack ? "Command interrupted by relay report" : matches ? null : "Relay state mismatch",
        } : { state: input.state, commandStatus: "idle", correlationId: null, errorMessage: null }),
      },
    });
    if (!row) return;
    if (changed && (ack || input.source === "PHYSICAL_SWITCH")) {
      await tx.activityLog.create({ data: { deviceId: row.id, state: input.state, source } });
    }
    return { row, source };
  });
  if (!updated) return false;
  broadcast(updated.row, updated.source);
  return true;
}
