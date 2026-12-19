import type { Device } from "@prisma/client";

export const COMMAND_TIMEOUT_MS = 5_000;
export const STALE_MS = 10_000;

export function wattFields(device: Device, online: boolean, now = Date.now()) {
  const wattAvailable = online && device.currentWatt !== null && device.wattAt !== null &&
    now - device.wattAt.getTime() <= STALE_MS;
  return {
    currentWatt: wattAvailable ? device.currentWatt : null,
    learnedWatt: device.learnedWatt,
    wattSource: wattAvailable ? device.wattSource : "none" as const,
    wattAt: device.wattAt,
    wattAvailable,
  };
}

export function deviceDto(device: Device & { node?: { isOnline: boolean } }) {
  const { commandSource, errorMessage, ...fields } = device;
  return {
    ...fields,
    targetState: device.state === "ON",
    ...wattFields(device, device.node?.isOnline ?? true),
    ...(errorMessage === null ? {} : { errorMessage }),
  };
}

export function commandResult(device: Device, commandPublished: boolean) {
  const { id, state, targetState, correlationId, reportedState, commandStatus, errorMessage,
    reportSource, lastReportedAt, lastCommandAt } = deviceDto(device);
  return {
    deviceId: id, id, state, targetState, correlationId, reportedState, commandStatus,
    reportSource, lastReportedAt, lastCommandAt, commandPublished,
    ok: commandPublished && commandStatus === "acked" && reportedState === targetState,
    ...(errorMessage ? { errorMessage, commandError: errorMessage } : {}),
  };
}
