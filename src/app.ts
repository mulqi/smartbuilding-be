import cors from "cors";
import express from "express";
import helmet from "helmet";
import morgan from "morgan";
import { env } from "./config/env";
import { errorHandler, notFoundHandler } from "./middlewares/errorHandler";
import { buildingRoutes } from "./modules/buildings/building.routes";
import { deviceRoutes } from "./modules/devices/device.routes";
import { nodeRoutes } from "./modules/nodes/node.routes";
import { scheduleRoutes } from "./modules/schedules/schedule.routes";
import { telemetryRoutes } from "./modules/telemetry/telemetry.routes";

export const app = express();

app.disable("x-powered-by");
app.use(helmet());
app.use(cors({ origin: env.CORS_ORIGINS, credentials: true }));
app.use(morgan(env.NODE_ENV === "production" ? "combined" : "dev"));
app.use(express.json({ limit: "1mb" }));

app.use("/api/v1", buildingRoutes);
app.use("/api/v1/nodes", nodeRoutes);
app.use("/api/v1/devices", deviceRoutes);
app.use("/api/v1/schedules", scheduleRoutes);
app.use("/api/v1/telemetry", telemetryRoutes);

app.use(notFoundHandler);
app.use(errorHandler);
