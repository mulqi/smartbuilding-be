import { prisma } from "../../config/prisma";
import { assertBuildingAccess, getBuildingScope } from "../../middlewares/auth";
import { AppError } from "../../middlewares/errorHandler";
import type { AuthenticatedUser } from "../auth/auth.service";

export async function listSchedules(buildingId: string, user: AuthenticatedUser) {
  assertBuildingAccess(user, buildingId);
  return prisma.schedule.findMany({
    where: { device: { buildingId } },
    orderBy: [{ timeOfDay: "asc" }, { name: "asc" }],
    include: {
      device: {
        select: {
          id: true,
          name: true,
          floorNumber: true,
          floor: true,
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
}, user: AuthenticatedUser) {
  const device = await prisma.device.findFirst({
    where: { id: input.deviceId, ...getBuildingScope(user) },
  });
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
  user: AuthenticatedUser,
) {
  await requireScheduleAccess(id, user);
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

export async function deleteSchedule(id: string, user: AuthenticatedUser) {
  await requireScheduleAccess(id, user);
  return prisma.schedule.delete({ where: { id } });
}

async function requireScheduleAccess(id: string, user: AuthenticatedUser): Promise<void> {
  const schedule = await prisma.schedule.findFirst({
    where: { id, device: getBuildingScope(user) },
    select: { id: true },
  });
  if (!schedule) throw new AppError("Schedule not found", 404, "SCHEDULE_NOT_FOUND");
}
