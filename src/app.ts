import cors from "cors";
import express from "express";
import type { RequestHandler } from "express";
import helmet from "helmet";
import morgan from "morgan";
import swaggerUi from "swagger-ui-express";
import { env } from "./config/env";
import { openApiSpec } from "./config/swagger";
import { errorHandler, notFoundHandler } from "./middlewares/errorHandler";
import { apiLimiter } from "./middlewares/rateLimiter";
import { authRoutes } from "./modules/auth/auth.routes";
import { buildingRoutes } from "./modules/buildings/building.routes";
import { deviceRoutes } from "./modules/devices/device.routes";
import { nodeRoutes } from "./modules/nodes/node.routes";
import { scheduleRoutes } from "./modules/schedules/schedule.routes";
import { telemetryRoutes } from "./modules/telemetry/telemetry.routes";
import { userRoutes } from "./modules/users/user.routes";

export const app = express();

const swaggerDocsSecurityHeaders: RequestHandler = (_request, response, next) => {
  response.setHeader(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "base-uri 'self'",
      "connect-src 'self'",
      "font-src 'self' data:",
      "form-action 'self'",
      "frame-ancestors 'self'",
      "img-src 'self' data:",
      "object-src 'none'",
      "script-src 'self' 'unsafe-inline'",
      "script-src-attr 'none'",
      "style-src 'self' 'unsafe-inline'",
    ].join("; "),
  );
  next();
};

app.disable("x-powered-by");
app.use(helmet());
app.use(
  cors({
    origin: env.CORS_ORIGINS,
    credentials: true,
    exposedHeaders: ["RateLimit-Reset", "RateLimit-Remaining", "Retry-After"],
  }),
);
app.use(morgan(env.NODE_ENV === "production" ? "combined" : "dev"));
app.use("/api/v1/buildings", express.json({ limit: "8mb" }));
app.use(express.json({ limit: "1mb" }));

app.get("/api/docs.json", (_request, response) => {
  response.json(openApiSpec);
});
app.use(
  "/api/docs",
  swaggerDocsSecurityHeaders,
  swaggerUi.serve,
  swaggerUi.setup(openApiSpec, { explorer: true }),
);

app.use("/api/v1", apiLimiter);
app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/users", userRoutes);
app.use("/api/v1", buildingRoutes);
app.use("/api/v1/nodes", nodeRoutes);
app.use("/api/v1/devices", deviceRoutes);
app.use("/api/v1/schedules", scheduleRoutes);
app.use("/api/v1/telemetry", telemetryRoutes);

app.use(notFoundHandler);
app.use(errorHandler);
