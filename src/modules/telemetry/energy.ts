import { AppError } from "../../middlewares/errorHandler";
import type { PowerMeter, Prisma } from "@prisma/client";
import { sum } from "./meter";

const HOUR = 3_600_000;

export function hourStart(time: number, timeZone: string) {
  const minute = new Intl.DateTimeFormat("en-US", { timeZone, minute: "numeric" }).format(time);
  return Math.floor(time / 60000) * 60000 - Number(minute) * 60000;
}

export async function accumulate(tx: Prisma.TransactionClient, prev: PowerMeter, next: PowerMeter, zone: string) {
  const end = +next.sampledAt;
  const duration = end - +prev.sampledAt;
  const energyDuration = prev.energyAt ? end - +prev.energyAt : 0;
  const delta = next.energyAt && +next.energyAt === end && next.energyWh !== null &&
    prev.energyWh !== null && next.energyWh >= prev.energyWh && energyDuration > 0 && energyDuration <= 30000
    ? next.energyWh - prev.energyWh : null;
  const start = delta === null ? +prev.sampledAt : end - energyDuration;
  if (end - start > 30000 || duration <= 0) return;
  for (let hour = hourStart(start, zone); hour < end; hour += HOUR) {
    const from = Math.max(hour, +prev.sampledAt);
    const to = Math.min(hour + HOUR, end);
    const seconds = Math.max(0, to - from) / 1000;
    const energySec = delta === null ? 0 : (to - Math.max(hour, start)) / 1000;
    const midpoint = ((from + to) / 2 - +prev.sampledAt) / duration;
    const integral = (a: number | null, b: number | null) =>
      a === null || b === null ? null : (a + midpoint * (b - a)) * seconds;
    const power = integral(prev.watts, next.watts);
    const current = integral(prev.current, next.current);
    const key = { nodeId: next.nodeId, recordedHour: new Date(hour) };
    const where = { nodeId_recordedHour: key };
    const old = await tx.meterEnergyBucket.findUnique({ where });
    const data = {
      energyWh: delta === null ? old?.energyWh ?? null :
        (old?.energyWh ?? 0) + delta * energySec * 1000 / energyDuration,
      energySec: (old?.energySec ?? 0) + energySec,
      wattSeconds: (old?.wattSeconds ?? 0) + (power ?? 0),
      ampSeconds: (old?.ampSeconds ?? 0) + (current ?? 0),
      powerSec: (old?.powerSec ?? 0) + (power === null ? 0 : seconds),
      currentSec: (old?.currentSec ?? 0) + (current === null ? 0 : seconds),
    };
    await tx.meterEnergyBucket.upsert({ where, create: { ...key, ...data }, update: data });
  }
}

export async function hourlySummary(db: Prisma.TransactionClient, buildingId: string, hours: number) {
  const building = await db.building.findUnique({
    where: { id: buildingId }, select: { timezone: true, _count: { select: { nodes: true } } },
  });
  if (!building) throw new AppError("Building not found", 404, "BUILDING_NOT_FOUND");
  const first = hourStart(Date.now(), building.timezone) - (hours - 1) * HOUR;
  const rows = await db.meterEnergyBucket.findMany({
    where: { meter: { node: { buildingId } }, recordedHour: { gte: new Date(first) } },
  });
  const groups = new Map<number, typeof rows>();
  for (const row of rows) {
    const group = groups.get(+row.recordedHour) ?? [];
    group.push(row);
    groups.set(+row.recordedHour, group);
  }
  return Array.from({ length: hours }, (_, i) => {
    const recordedHour = new Date(first + i * HOUR);
    const group = groups.get(+recordedHour) ?? [];
    const energyWh = sum(group.map((r) => r.energyWh));
    return {
      recordedHour, energyWh, kWh: energyWh === null ? null : energyWh / 1000,
      avgWatt: sum(group.map((r) => r.powerSec ? r.wattSeconds / r.powerSec : null)),
      avgCurrentA: sum(group.map((r) => r.currentSec ? r.ampSeconds / r.currentSec : null)),
      partial: !group.length || group.length < building._count.nodes ||
        group.some((r) => Math.min(r.powerSec, r.energySec, r.currentSec) < 3600),
    };
  });
}
