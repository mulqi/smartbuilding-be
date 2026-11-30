import { prisma } from "../../config/prisma";
import { AppError } from "../../middlewares/errorHandler";

export async function listSchedules(buildingId: string) {
  return prisma.schedule.findMany({
    where: { device: { buildingId } },
    orderBy: [{ timeOfDay: "asc" }, { name: "asc" }],
    include: {
      device: {
        select: {
          id: true,
          name: true,
          floorNumber: true,
          roomZone: true,
          category: true,
          state: true,
        },
      },
    },
  });
}

export async function createSchedule(input: {
  deviceId: string;
  name: string;
  actionState: "ON" | "OFF";
  timeOfDay: string;
  daysOfWeek: number[];
  isEnabled: boolean;
}) {
  const device = await prisma.device.findUnique({ where: { id: input.deviceId } });
  if (!device) throw new AppError("Device not found", 404, "DEVICE_NOT_FOUND");
  return prisma.schedule.create({ data: input });
}

export async function updateSchedule(
  id: string,
  input: {
    name?: string | undefined;
    actionState?: "ON" | "OFF" | undefined;
    timeOfDay?: string | undefined;
    daysOfWeek?: number[] | undefined;
    isEnabled?: boolean | undefined;
  },
) {
  return prisma.schedule.update({
    where: { id },
    data: {
      ...(input.name === undefined ? {} : { name: input.name }),
      ...(input.actionState === undefined ? {} : { actionState: input.actionState }),
      ...(input.timeOfDay === undefined ? {} : { timeOfDay: input.timeOfDay }),
      ...(input.daysOfWeek === undefined ? {} : { daysOfWeek: input.daysOfWeek }),
      ...(input.isEnabled === undefined ? {} : { isEnabled: input.isEnabled }),
    },
  });
}

export async function deleteSchedule(id: string) {
  return prisma.schedule.delete({ where: { id } });
}
