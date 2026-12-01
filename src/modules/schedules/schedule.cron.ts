import cron from "node-cron";
import { prisma } from "../../config/prisma";
import { toggleDevice } from "../devices/device.service";
import { emitScheduleTriggered } from "../../realtime/socket";

const weekdayNumbers: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

let schedulerTask: ReturnType<typeof cron.schedule> | null = null;

export function startScheduleCron(): void {
  if (schedulerTask) return;
  schedulerTask = cron.schedule("* * * * *", () => {
    void evaluateSchedules().catch((error: unknown) => {
      console.error("Schedule evaluation failed", error);
    });
  });
}

export function stopScheduleCron(): void {
  schedulerTask?.stop();
  schedulerTask = null;
}

async function evaluateSchedules(): Promise<void> {
  const schedules = await prisma.schedule.findMany({
    where: { isEnabled: true },
    include: { device: { include: { building: true } } },
  });
  const now = new Date();
  const minuteStart = new Date(now);
  minuteStart.setUTCSeconds(0, 0);

  for (const schedule of schedules) {
    const timeParts = new Intl.DateTimeFormat("en-US", {
      timeZone: schedule.device.building.timezone,
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(now);
    const parts = new Map(timeParts.map(({ type, value }) => [type, value]));
    const day = weekdayNumbers[parts.get("weekday") ?? ""];
    const timeOfDay = `${parts.get("hour") ?? ""}:${parts.get("minute") ?? ""}`;
    if (timeOfDay !== schedule.timeOfDay || day === undefined || !schedule.daysOfWeek.includes(day)) {
      continue;
    }

    const claimed = await prisma.schedule.updateMany({
      where: {
        id: schedule.id,
        isEnabled: true,
        OR: [{ lastRunAt: null }, { lastRunAt: { lt: minuteStart } }],
      },
      data: { lastRunAt: now },
    });
    if (claimed.count === 0) continue;

    try {
      await toggleDevice(schedule.deviceId, schedule.actionState, "SCHEDULE");
      emitScheduleTriggered({
        scheduleId: schedule.id,
        deviceId: schedule.deviceId,
        buildingId: schedule.device.buildingId,
        deviceName: schedule.device.name,
        actionState: schedule.actionState,
        executedAt: now,
      });
    } catch (error: unknown) {
      await prisma.schedule.updateMany({
        where: { id: schedule.id, lastRunAt: now },
        data: { lastRunAt: schedule.lastRunAt },
      });
      console.error(`Schedule execution failed for ${schedule.id}`, error);
    }
  }
}
