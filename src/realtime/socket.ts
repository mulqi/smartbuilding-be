import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import type { DeviceState, TriggerSource } from "@prisma/client";
import { env } from "../config/env";

export interface DeviceUpdatedEvent {
  deviceId: string;
  buildingId: string;
  floorNumber: number;
  state: DeviceState;
  currentWatt: number;
  lastToggledAt: Date | null;
  source: TriggerSource;
}

export interface NodeStatusEvent {
  nodeId: string;
  hardwareUid: string;
  buildingId: string;
  floorNumber: number;
  isOnline: boolean;
  ipAddress: string | null;
  wifiRssi: number | null;
  lastSeenAt: Date | null;
}

export interface TelemetryUpdatedEvent {
  buildingId: string;
  floorNumber: number;
  deviceId: string;
  currentWatt: number;
  totalBuildingWatt: number;
}

export interface ScheduleTriggeredEvent {
  scheduleId: string;
  deviceId: string;
  deviceName: string;
  actionState: DeviceState;
  executedAt: Date;
}

interface ClientToServerEvents {}

interface ServerToClientEvents {
  "device:updated": (payload: DeviceUpdatedEvent) => void;
  "node:status": (payload: NodeStatusEvent) => void;
  "telemetry:updated": (payload: TelemetryUpdatedEvent) => void;
  "schedule:triggered": (payload: ScheduleTriggeredEvent) => void;
}

let socketServer: Server<ClientToServerEvents, ServerToClientEvents> | null = null;

export function initializeSocket(server: HttpServer): Server<ClientToServerEvents, ServerToClientEvents> {
  socketServer = new Server<ClientToServerEvents, ServerToClientEvents>(server, {
    cors: { origin: env.CORS_ORIGINS, credentials: true },
  });
  return socketServer;
}

function getSocketServer(): Server<ClientToServerEvents, ServerToClientEvents> {
  if (!socketServer) throw new Error("Socket.IO server has not been initialized");
  return socketServer;
}

export function emitDeviceUpdated(payload: DeviceUpdatedEvent): void {
  getSocketServer().emit("device:updated", payload);
}

export function emitNodeStatus(payload: NodeStatusEvent): void {
  getSocketServer().emit("node:status", payload);
}

export function emitTelemetryUpdated(payload: TelemetryUpdatedEvent): void {
  getSocketServer().emit("telemetry:updated", payload);
}

export function emitScheduleTriggered(payload: ScheduleTriggeredEvent): void {
  getSocketServer().emit("schedule:triggered", payload);
}
