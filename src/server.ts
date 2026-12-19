import { expireCommands } from "./modules/devices/device.service";
import { expireMeters } from "./modules/telemetry/telemetry.service";
import { createServer } from "node:http";
import { app } from "./app";
import { connectMqtt, disconnectMqtt } from "./config/mqtt";
import { env } from "./config/env";
import { prisma } from "./config/prisma";
import { startScheduleCron, stopScheduleCron } from "./modules/schedules/schedule.cron";
import { initializeSocket } from "./realtime/socket";

const httpServer = createServer(app);
const socketServer = initializeSocket(httpServer);

connectMqtt();
startScheduleCron();

function periodic(task: () => Promise<void>, interval: number) {
  let busy = false;
  return setInterval(async () => {
    if (busy) return;
    busy = true;
    try { await task(); } catch (error) { console.error(task.name, error); }
    finally { busy = false; }
  }, interval);
}

const timers = [
  periodic(expireCommands, 250),
  periodic(expireMeters, 1000),
  periodic(async () => {
    await prisma.meterReading.deleteMany({ where: { slot: { lt: new Date(Date.now() - 48 * 3600000) } } });
  }, 3600000),
];

httpServer.listen(env.PORT, () => {
  console.info(`Smartbuilding API listening on port ${env.PORT}`);
});

let isShuttingDown = false;

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.info(`Received ${signal}; shutting down gracefully`);
  stopScheduleCron();
  timers.forEach(clearInterval);

  try {
    await new Promise<void>((resolve) => socketServer.close(() => resolve()));
    await Promise.all([disconnectMqtt(), prisma.$disconnect()]);
    console.info("Shutdown complete");
  } catch (error: unknown) {
    console.error("Graceful shutdown failed", error);
    process.exitCode = 1;
  }
}

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));
