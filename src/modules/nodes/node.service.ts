import { prisma } from "../../config/prisma";
import { assertBuildingAccess, getBuildingScope } from "../../middlewares/auth";
import { AppError } from "../../middlewares/errorHandler";
import type { AuthenticatedUser } from "../auth/auth.service";

export async function listNodes(buildingId: string | undefined, user: AuthenticatedUser) {
  return prisma.controllerNode.findMany({
    where: { ...(buildingId ? { buildingId } : {}), ...getBuildingScope(user) },
    orderBy: [{ floorNumber: "asc" }, { name: "asc" }],
    include: { _count: { select: { devices: true } } },
  });
}

export async function registerNode(input: {
  buildingId: string;
  hardwareUid: string;
  name: string;
  floorNumber: number;
}, user: AuthenticatedUser) {
  assertBuildingAccess(user, input.buildingId);
  const building = await prisma.building.findUnique({ where: { id: input.buildingId } });
  if (!building) throw new AppError("Building not found", 404, "BUILDING_NOT_FOUND");
  return prisma.controllerNode.create({ data: input });
}

export async function removeNode(id: string, user: AuthenticatedUser): Promise<void> {
  const result = await prisma.controllerNode.deleteMany({
    where: { id, ...getBuildingScope(user) },
  });
  if (result.count === 0) throw new AppError("Node not found", 404, "NODE_NOT_FOUND");
}

export async function updateNodeStatus(input: {
  buildingCode: string;
  hardwareUid: string;
  online: boolean;
  ipAddress?: string;
  wifiRssi?: number;
}) {
  const node = await prisma.controllerNode.findFirst({
    where: { hardwareUid: input.hardwareUid, building: { code: input.buildingCode } },
  });
  if (!node) return null;

  const updated = await prisma.controllerNode.update({
    where: { id: node.id },
    data: {
      isOnline: input.online,
      lastSeenAt: new Date(),
      ...(input.ipAddress === undefined ? {} : { ipAddress: input.ipAddress }),
      ...(input.wifiRssi === undefined ? {} : { wifiRssi: input.wifiRssi }),
    },
  });
  return updated;
}
