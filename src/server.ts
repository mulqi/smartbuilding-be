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

httpServer.listen(env.PORT, () => {
  console.info(`Smartbuilding API listening on port ${env.PORT}`);
});

let isShuttingDown = false;

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.info(`Received ${signal}; shutting down gracefully`);
  stopScheduleCron();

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
