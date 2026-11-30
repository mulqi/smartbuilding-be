import { prisma } from "../../config/prisma";
import { AppError } from "../../middlewares/errorHandler";

export async function listNodes(buildingId?: string) {
  return prisma.controllerNode.findMany({
    ...(buildingId ? { where: { buildingId } } : {}),
    orderBy: [{ floorNumber: "asc" }, { name: "asc" }],
    include: { _count: { select: { devices: true } } },
  });
}

export async function registerNode(input: {
  buildingId: string;
  hardwareUid: string;
  name: string;
  floorNumber: number;
}) {
  const building = await prisma.building.findUnique({ where: { id: input.buildingId } });
  if (!building) throw new AppError("Building not found", 404, "BUILDING_NOT_FOUND");
  return prisma.controllerNode.create({ data: input });
}

export async function removeNode(id: string) {
  return prisma.controllerNode.delete({ where: { id } });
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
