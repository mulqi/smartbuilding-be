import type { deviceDto, wattFields } from "../modules/devices/device.dto";
import type { meterEvent } from "../modules/telemetry/meter";
import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import { Role, type Building, type DeviceState } from "@prisma/client";
import { env } from "../config/env";
import {
  getActivePrincipal,
  verifyAccessToken,
  type AuthenticatedUser,
} from "../modules/auth/auth.service";

interface BuildingUpdatedEvent {
  buildingId: string;
  building: Building;
}

export type DeviceUpdatedEvent = Omit<ReturnType<typeof deviceDto>, "id"> & {
  deviceId: string;
  source: string;
};

export type MeterUpdatedEvent = ReturnType<typeof meterEvent>;

export interface NodeStatusEvent {
  id: string;
  floor: string;
  totalPorts: number;
  nodeId: string;
  hardwareUid: string;
  buildingId: string;
  floorNumber: number;
  isOnline: boolean;
  ipAddress: string | null;
  wifiRssi: number | null;
  lastSeenAt: Date | null;
}

export type TelemetryUpdatedEvent = ReturnType<typeof wattFields> & {
  buildingId: string;
  floor: string;
  deviceId: string;
  totalBuildingWatt: number | null;
  totalBuildingCurrentA: number | null;
  powerAvailable: boolean;
  partial: boolean;
  stale: boolean;
  sampledAt: string;
};

export interface ScheduleTriggeredEvent {
  scheduleId: string;
  correlationId: string | null;
  deviceId: string;
  buildingId: string;
  deviceName: string;
  actionState: DeviceState;
  executedAt: Date;
}

interface ClientToServerEvents {}

interface ServerToClientEvents {
  "meter:updated": (payload: MeterUpdatedEvent) => void;
  "building:updated": (payload: BuildingUpdatedEvent) => void;
  "device:updated": (payload: DeviceUpdatedEvent) => void;
  "node:status": (payload: NodeStatusEvent) => void;
  "telemetry:updated": (payload: TelemetryUpdatedEvent) => void;
  "schedule:triggered": (payload: ScheduleTriggeredEvent) => void;
}

interface SocketData {
  user: AuthenticatedUser | null;
}

type SocketServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

const superAdminRoom = "role:SUPER_ADMIN";
const buildingRoom = (buildingId: string): string => `building:${buildingId}`;
const userRoom = (userId: string): string => `user:${userId}`;

let socketServer: SocketServer | null = null;

export function initializeSocket(server: HttpServer): SocketServer {
  socketServer = new Server<
    ClientToServerEvents,
    ServerToClientEvents,
    Record<string, never>,
    SocketData
  >(server, {
    cors: { origin: env.CORS_ORIGINS, credentials: true },
  });
  socketServer.use(async (socket, next) => {
    const token = getHandshakeToken(socket.handshake.auth.token, socket.handshake.headers.authorization);
    if (!token) {
      next(new Error("Unauthorized"));
      return;
    }

    try {
      const userId = verifyAccessToken(token);
      const user = userId ? await getActivePrincipal(userId) : null;
      if (!user) {
        next(new Error("Unauthorized"));
        return;
      }
      socket.data.user = user;
      next();
    } catch (error: unknown) {
      console.error("Socket.IO authentication failed", error);
      next(new Error("Authentication service unavailable"));
    }
  });
  socketServer.on("connection", (socket) => {
    const user = socket.data.user;
    if (!user) {
      socket.disconnect(true);
      return;
    }
    void socket.join(userRoom(user.id));
    if (user.role === Role.SUPER_ADMIN) {
      void socket.join(superAdminRoom);
    } else if (user.buildingId) {
      void socket.join(buildingRoom(user.buildingId));
    }
  });
  return socketServer;
}

function getSocketServer(): SocketServer {
  if (!socketServer) throw new Error("Socket.IO server has not been initialized");
  return socketServer;
}

export function disconnectUserSockets(userId: string): void {
  socketServer?.in(userRoom(userId)).disconnectSockets(true);
}

export function emitBuildingUpdated(payload: BuildingUpdatedEvent): void {
  socketServer?.to(superAdminRoom).to(buildingRoom(payload.buildingId))
    .emit("building:updated", payload);
}

export function emitDeviceUpdated(payload: DeviceUpdatedEvent): void {
  getSocketServer()
    .to(superAdminRoom)
    .to(buildingRoom(payload.buildingId))
    .emit("device:updated", payload);
}

export function emitNodeStatus(payload: NodeStatusEvent): void {
  getSocketServer()
    .to(superAdminRoom)
    .to(buildingRoom(payload.buildingId))
    .emit("node:status", payload);
}

export function emitTelemetryUpdated(payload: TelemetryUpdatedEvent): void {
  getSocketServer()
    .to(superAdminRoom)
    .to(buildingRoom(payload.buildingId))
    .emit("telemetry:updated", payload);
}

export function emitScheduleTriggered(payload: ScheduleTriggeredEvent): void {
  getSocketServer()
    .to(superAdminRoom)
    .to(buildingRoom(payload.buildingId))
    .emit("schedule:triggered", payload);
}

function getHandshakeToken(authToken: unknown, authorization: string | string[] | undefined): string | null {
  if (typeof authToken === "string" && authToken.trim()) {
    const value = authToken.trim();
    return value.startsWith("Bearer ") ? value.slice(7).trim() : value;
  }
  if (typeof authorization !== "string") return null;
  const [scheme, token, ...extra] = authorization.trim().split(/\s+/);
  if (scheme?.toLowerCase() !== "bearer" || !token || extra.length > 0) return null;
  return token;
}

export function emitMeterUpdated(payload: MeterUpdatedEvent): void {
  getSocketServer().to(superAdminRoom).to(buildingRoom(payload.buildingId)).emit("meter:updated", payload);
}
