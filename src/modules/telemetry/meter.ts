import type { Device, PowerMeter } from "@prisma/client";
import { STALE_MS } from "../devices/device.dto";

export const SLOT_MS = 10_000;
export const slotOf = (time: number) => Math.floor(time / SLOT_MS) * SLOT_MS;
type Sample = Pick<PowerMeter, "sampledAt" | "watts" | "voltage" | "current" | "frequency" |
  "powerFactor" | "overPowerAlarm" | "stale">;

export function meterEvent(buildingId: string, nodeId: string, meter: Sample, online: boolean, now = Date.now()) {
  const stale = !online || meter.stale || now - +meter.sampledAt > STALE_MS;
  const { watts, voltage, current, frequency, powerFactor } = meter;
  return {
    buildingId, nodeId, sampledAt: meter.sampledAt.toISOString(),
    watts: stale ? null : watts, voltage, current, frequency, powerFactor,
    powerAvailable: !stale && watts !== null,
    partial: stale || [watts, voltage, current, frequency, powerFactor].includes(null),
    stale, alarms: meter.overPowerAlarm ? ["OVER_POWER"] : [],
  };
}

export function sum(values: (number | null)[]) {
  const valid = values.filter((n) => n !== null);
  return valid.length ? valid.reduce((a, b) => a + b, 0) : null;
}

function mean(values: (number | null)[]) {
  const total = sum(values);
  return total === null ? null : total / values.filter((n) => n !== null).length;
}

export function aggregate(samples: Sample[], count: number) {
  const valid = samples.filter((s) => !s.stale);
  const watts = sum(valid.map((s) => s.watts));
  return {
    watts, current: sum(valid.map((s) => s.current)),
    voltage: mean(valid.map((s) => s.voltage)), frequency: mean(valid.map((s) => s.frequency)),
    powerFactor: mean(valid.map((s) => s.powerFactor)),
    partial: !valid.length || valid.length < count ||
      valid.some((s) => [s.watts, s.current, s.voltage, s.frequency, s.powerFactor].includes(null)),
    stale: !valid.length || samples.some((s) => s.stale),
    alarms: samples.some((s) => s.overPowerAlarm) ? ["OVER_POWER"] : [],
  };
}

export function snapshot(buildingId: string, nodes: { id: string; isOnline: boolean; meter: PowerMeter | null }[]) {
  const now = Date.now();
  const meters = nodes.flatMap(({ id, isOnline, meter }) =>
    meter ? [meterEvent(buildingId, id, meter, isOnline, now)] : []);
  const totalCurrentWatts = sum(meters.map((m) => m.watts));
  return {
    meters, totalCurrentWatts,
    totalBuildingCurrentA: sum(meters.map((m) => m.stale ? null : m.current)),
    powerAvailable: totalCurrentWatts !== null,
    partial: !meters.length || meters.length < nodes.length || meters.some((m) => m.partial),
    stale: !meters.length || meters.some((m) => m.stale),
  };
}

export function historySlots(samples: Sample[], count: number, size: number, now = Date.now()) {
  const slots = new Map<number, Sample[]>();
  for (const sample of samples) {
    const slot = slotOf(+sample.sampledAt);
    const group = slots.get(slot) ?? [];
    group.push(sample);
    slots.set(slot, group);
  }
  return Array.from({ length: size }, (_, index) => {
    const group = slots.get(slotOf(now) - (size - 1 - index) * SLOT_MS) ?? [];
    const timestamp = group.length ? Math.max(...group.map((s) => +s.sampledAt)) : null;
    const point = aggregate(group, count);
    // The redesign HTTP adapter reads the unit-suffixed names before mapping TelemetryPoint.
    return { timestamp, ...point, recordedAt: timestamp === null ? null : new Date(timestamp).toISOString(),
      powerW: point.watts, voltageV: point.voltage, currentA: point.current, frequencyHz: point.frequency };
  });
}

export function allocate(devices: Device[], meter: PowerMeter) {
  const active = devices.filter((d) => d.reportedState === true);
  const weight = (d: Device) => d.learnedWatt !== null && d.learnedWatt > 0 ? d.learnedWatt : d.ratedWatt;
  const total = active.reduce((acc, d) => acc + weight(d), 0);
  const available = !meter.stale && meter.watts !== null &&
    devices.every((d) => d.reportedState !== null && (!d.lastToggledAt || d.lastToggledAt <= meter.sampledAt));
  const power = meter.watts === null ? null : Math.max(0, meter.watts - meter.baselineW);
  return devices.map((device) => {
    const wattAt = meter.sampledAt;
    if (!available || power === null) return { currentWatt: null, wattSource: "none", wattAt } as const;
    if (!device.reportedState) return { currentWatt: 0, wattSource: "none", wattAt } as const;
    if (active.length === 1) {
      const stable = devices.every((d) => d.lastToggledAt && +wattAt - +d.lastToggledAt >= 3000);
      return { currentWatt: power, wattSource: "measured", wattAt,
        ...(stable && power > 0 && meter.overPowerAlarm === false && device.learnedWatt === null
          ? { learnedWatt: power } : {}) } as const;
    }
    return {
      currentWatt: total ? power * weight(device) / total : power / active.length,
      wattSource: (device.learnedWatt ?? 0) > 0 ? "learned" : device.ratedWatt > 0 ? "rated" : "none",
      wattAt,
    } as const;
  });
}
