import { prisma } from "../../config/prisma";

export async function createBuilding(input: {
  code: string;
  name: string;
  address?: string | null | undefined;
  timezone: string;
}) {
  return prisma.building.create({
    data: {
      code: input.code,
      name: input.name,
      timezone: input.timezone,
      ...(input.address === undefined ? {} : { address: input.address }),
    },
  });
}

export async function listBuildings() {
  return prisma.building.findMany({
    orderBy: { name: "asc" },
    include: { _count: { select: { nodes: true, devices: true } } },
  });
}

export async function getBuildingOverview(buildingId: string) {
  const building = await prisma.building.findUnique({
    where: { id: buildingId },
    include: {
      nodes: { select: { id: true, isOnline: true } },
      devices: {
        orderBy: [{ floorNumber: "asc" }, { name: "asc" }],
        include: {
          node: {
            select: { id: true, name: true, hardwareUid: true, isOnline: true },
          },
        },
      },
    },
  });

  if (!building) return null;

  const devicesByFloor = new Map<number, typeof building.devices>();
  for (const device of building.devices) {
    const floorDevices = devicesByFloor.get(device.floorNumber) ?? [];
    floorDevices.push(device);
    devicesByFloor.set(device.floorNumber, floorDevices);
  }

  return {
    ...building,
    summary: {
      totalDevices: building.devices.length,
      activeDevices: building.devices.filter((device) => device.state === "ON").length,
      onlineNodes: building.nodes.filter((node) => node.isOnline).length,
      totalCurrentWatts: building.devices.reduce((total, device) => total + device.currentWatt, 0),
    },
    floors: [...devicesByFloor.entries()]
      .sort(([first], [second]) => first - second)
      .map(([floorNumber, devices]) => ({ floorNumber, devices })),
  };
}
