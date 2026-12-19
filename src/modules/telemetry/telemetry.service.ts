import type { Device, PowerMeter } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { assertBuildingAccess } from "../../middlewares/auth";
import { AppError } from "../../middlewares/errorHandler";
import { emitMeterUpdated, emitTelemetryUpdated } from "../../realtime/socket";
import type { AuthenticatedUser } from "../auth/auth.service";
import { STALE_MS, wattFields } from "../devices/device.dto";
import { allocate, historySlots, SLOT_MS, slotOf, snapshot } from "./meter";
import { accumulate, hourlySummary } from "./energy";
import type { MeterInput } from "./telemetry.schema";

export async function getTelemetrySummary(buildingId: string, hours: number, user: AuthenticatedUser) {
  assertBuildingAccess(user, buildingId);
  return hourlySummary(prisma, buildingId, hours);
}

export async function getActivityLogs(buildingId: string, limit: number, user: AuthenticatedUser) {
  assertBuildingAccess(user, buildingId);
  return prisma.activityLog.findMany({
    where: { device: { buildingId } },
    orderBy: { createdAt: "desc" }, take: limit,
    include: { device: { select: { id: true, name: true, floor: true, roomZone: true } } },
  });
}

export async function getTelemetryHistory(
  buildingId: string, range: "15m" | "1h", nodeId: string | undefined, user: AuthenticatedUser,
) {
  assertBuildingAccess(user, buildingId);
  const nodes = await prisma.controllerNode.findMany({
    where: { buildingId, ...(nodeId ? { id: nodeId } : {}) }, select: { id: true },
  });
  if (nodeId && !nodes.length) throw new AppError("Node not found", 404, "NODE_NOT_FOUND");
  const now = Date.now();
  const size = range === "15m" ? 90 : 360;
  const rows = await prisma.meterReading.findMany({
    where: { nodeId: { in: nodes.map((n) => n.id) },
      slot: { gte: new Date(slotOf(now) - (size - 1) * SLOT_MS) } },
  });
  return historySlots(rows, nodes.length, size, now);
}

export async function broadcastMeter(buildingId: string, meter: PowerMeter, devices: Device[]) {
  const nodes = await prisma.controllerNode.findMany({
    where: { buildingId }, select: { id: true, isOnline: true, meter: true },
  });
  const online = nodes.some((n) => n.id === meter.nodeId && n.isOnline);
  const { meters, totalCurrentWatts, ...flags } = snapshot(buildingId, nodes);
  const event = meters.find((m) => m.nodeId === meter.nodeId);
  if (!event || event.sampledAt !== meter.sampledAt.toISOString()) return;
  emitMeterUpdated(event);
  for (const device of devices) {
    emitTelemetryUpdated({
      buildingId, floor: device.floor, deviceId: device.id, ...wattFields(device, online && !event.stale),
      ...flags, totalBuildingWatt: totalCurrentWatts, sampledAt: meter.sampledAt.toISOString(),
    });
  }
}

export async function recordTelemetry(buildingCode: string, hardwareUid: string, input: MeterInput) {
  const node = await prisma.controllerNode.findFirst({
    where: { hardwareUid, building: { code: buildingCode } }, include: { building: true },
  });
  if (!node) return false;
  const nodeId = node.id;
  const sampledAt = new Date(input.timestamp);
  if (+sampledAt > Date.now() + 5000) return false;
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "ControllerNode" WHERE id = ${nodeId} FOR UPDATE`;
    const previous = await tx.powerMeter.findUnique({ where: { nodeId } });
    if (previous && previous.sampledAt >= sampledAt) return;
    const sample = {
      sampledAt, watts: input.powerW, current: input.currentA, voltage: input.voltageV,
      frequency: input.frequencyHz, powerFactor: input.powerFactor,
      overPowerAlarm: input.overPowerAlarm ?? previous?.overPowerAlarm ?? null,
      stale: Date.now() - +sampledAt > STALE_MS,
    };
    const data = { ...sample, ...(input.energyWh === null ? {} : { energyWh: input.energyWh, energyAt: sampledAt }) };
    const meter = await tx.powerMeter.upsert({ where: { nodeId }, create: { nodeId, ...data }, update: data });
    const slot = new Date(slotOf(+sampledAt));
    await tx.meterReading.upsert({
      where: { nodeId_slot: { nodeId, slot } }, create: { nodeId, slot, ...sample }, update: sample,
    });
    if (previous) await accumulate(tx, previous, meter, node.building.timezone);
    const devices = await tx.device.findMany({ where: { nodeId } });
    const allocations = allocate(devices, meter);
    const updated = await Promise.all(devices.map((device, i) => tx.device.update({
      where: { id: device.id }, data: allocations[i]!,
    })));
    return { meter, updated };
  });
  if (result) await broadcastMeter(node.buildingId, result.meter, result.updated);
  return true;
}

export async function expireMeters() {
  const expired = await prisma.powerMeter.updateManyAndReturn({
    where: { stale: false, sampledAt: { lt: new Date(Date.now() - STALE_MS) } },
    data: { stale: true },
  });
  for (const meter of expired) {
    const node = await prisma.controllerNode.findUnique({
      where: { id: meter.nodeId }, include: { devices: true },
    });
    if (node) await broadcastMeter(node.buildingId, meter, node.devices);
  }
}
