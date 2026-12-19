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

interface LocalScheduleMinute {
  day: number | undefined;
  timeOfDay: string;
  key: string;
}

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
    const timezone = schedule.device.building.timezone;
    const localMinute = getScheduleLocalMinute(now, timezone);
    if (
      localMinute.timeOfDay !== schedule.timeOfDay ||
      localMinute.day === undefined ||
      !schedule.daysOfWeek.includes(localMinute.day)
    ) {
      continue;
    }

    if (
      schedule.lastRunAt !== null &&
      getScheduleLocalMinute(schedule.lastRunAt, timezone).key === localMinute.key
    ) {
      continue;
    }

    const claimed = await prisma.schedule.updateMany({
      where: {
        id: schedule.id,
        isEnabled: true,
        OR: [{ lastRunAt: null }, { lastRunAt: { lt: minuteStart } }],
      },
      data: { lastRunAt: minuteStart },
    });
    if (claimed.count === 0) continue;

    try {
      const result = await toggleDevice(schedule.deviceId, schedule.actionState, "SCHEDULE");
      if (!result.commandPublished) continue;
      emitScheduleTriggered({
        correlationId: result.correlationId,
        scheduleId: schedule.id,
        deviceId: schedule.deviceId,
        buildingId: schedule.device.buildingId,
        deviceName: schedule.device.name,
        actionState: schedule.actionState,
        executedAt: now,
      });
    } catch (error: unknown) {
      await prisma.schedule.updateMany({
        where: { id: schedule.id, lastRunAt: minuteStart },
        data: { lastRunAt: schedule.lastRunAt },
      });
      console.error(`Schedule execution failed for ${schedule.id}`, error);
    }
  }
}

export function getScheduleLocalMinute(date: Date, timezone: string): LocalScheduleMinute {
  const formattedParts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const parts = new Map(formattedParts.map(({ type, value }) => [type, value]));
  const year = parts.get("year") ?? "";
  const month = parts.get("month") ?? "";
  const dayOfMonth = parts.get("day") ?? "";
  const hour = parts.get("hour") ?? "";
  const minute = parts.get("minute") ?? "";

  return {
    day: weekdayNumbers[parts.get("weekday") ?? ""],
    timeOfDay: `${hour}:${minute}`,
    key: `${year}-${month}-${dayOfMonth}T${hour}:${minute}`,
  };
}
