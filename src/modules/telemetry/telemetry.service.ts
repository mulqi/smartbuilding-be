import { prisma } from "../../config/prisma";
import { assertBuildingAccess } from "../../middlewares/auth";
import { emitTelemetryUpdated } from "../../realtime/socket";
import type { AuthenticatedUser } from "../auth/auth.service";

export async function getTelemetrySummary(
  buildingId: string,
  hours: number,
  user: AuthenticatedUser,
) {
  assertBuildingAccess(user, buildingId);
  const since = new Date(Date.now() - hours * 60 * 60 * 1000);
  const buckets = await prisma.hourlyEnergyLog.groupBy({
    by: ["recordedHour"],
    where: {
      recordedHour: { gte: since },
      device: { buildingId },
    },
    orderBy: { recordedHour: "asc" },
    _sum: { energyWh: true },
    _avg: { avgWatt: true },
  });

  return buckets.map((bucket) => {
    const energyWh = bucket._sum.energyWh ?? 0;
    return {
      recordedHour: bucket.recordedHour,
      energyWh,
      kWh: energyWh / 1000,
      avgWatt: bucket._avg.avgWatt ?? 0,
    };
  });
}

export async function getActivityLogs(
  buildingId: string,
  limit: number,
  user: AuthenticatedUser,
) {
  assertBuildingAccess(user, buildingId);
  return prisma.activityLog.findMany({
    where: { device: { buildingId } },
    orderBy: { createdAt: "desc" },
    take: limit,
    include: {
      device: { select: { id: true, name: true, floorNumber: true, roomZone: true } },
    },
  });
}

export async function recordTelemetry(
  buildingCode: string,
  hardwareUid: string,
  channels: Array<{ ch: number; watt: number }>,
): Promise<boolean> {
  const node = await prisma.controllerNode.findFirst({
    where: { hardwareUid, building: { code: buildingCode } },
  });
  if (!node) return false;

  const now = new Date();
  const recordedHour = new Date(now);
  recordedHour.setUTCMinutes(0, 0, 0);

  for (const sample of channels) {
    const device = await prisma.device.findUnique({
      where: { nodeId_channel: { nodeId: node.id, channel: sample.ch } },
    });
    if (!device) {
      console.warn(`Ignoring telemetry for unknown channel ${sample.ch} on node ${hardwareUid}`);
      continue;
    }

    const existing = await prisma.hourlyEnergyLog.findUnique({
      where: { deviceId_recordedHour: { deviceId: device.id, recordedHour } },
    });
    const sampleCount = existing?.sampleCount ?? 0;
    const averageWatt = existing
      ? (existing.avgWatt * sampleCount + sample.watt) / (sampleCount + 1)
      : sample.watt;

    await prisma.$transaction([
      prisma.device.update({
        where: { id: device.id },
        data: { currentWatt: sample.watt },
      }),
      prisma.hourlyEnergyLog.upsert({
        where: { deviceId_recordedHour: { deviceId: device.id, recordedHour } },
        create: {
          deviceId: device.id,
          recordedHour,
          sampleCount: 1,
          avgWatt: sample.watt,
          energyWh: sample.watt / 60,
        },
        update: {
          sampleCount: { increment: 1 },
          avgWatt: averageWatt,
          energyWh: { increment: sample.watt / 60 },
        },
      }),
    ]);

    const total = await prisma.device.aggregate({
      where: { buildingId: node.buildingId },
      _sum: { currentWatt: true },
    });
    emitTelemetryUpdated({
      buildingId: node.buildingId,
      floorNumber: device.floorNumber,
      deviceId: device.id,
      currentWatt: sample.watt,
      totalBuildingWatt: total._sum.currentWatt ?? 0,
    });
  }
  return true;
}
