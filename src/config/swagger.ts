import type { JsonObject } from "./swagger/helpers";
import * as common from "./swagger/common";
import * as auth from "./swagger/auth";
import * as users from "./swagger/users";
import * as buildings from "./swagger/buildings";
import * as nodes from "./swagger/nodes";
import * as devices from "./swagger/devices";
import * as schedules from "./swagger/schedules";
import * as telemetry from "./swagger/telemetry";

export const openApiSpec: JsonObject = {
  openapi: "3.0.3",
  info: {
    title: "GardaVolt Smart Building API",
    version: "1.0.0",
    description:
      "REST API for building overviews, ESP32 controller nodes, devices, schedules, telemetry, and activity logs. Data access is scoped by SUPER_ADMIN, BUILDING_ADMIN, and OPERATOR roles.",
  },
  servers: [{ url: "/api/v1", description: "Current server" }],
  tags: [
    { name: "Health", description: "Service and dependency health" },
    { name: "Authentication", description: "Bearer token authentication" },
    { name: "Users", description: "User profiles, settings, and administration" },
    { name: "Buildings", description: "Building metadata and tenant-scoped floor overviews" },
    { name: "Controller Nodes", description: "Tenant-scoped ESP32 controller provisioning" },
    { name: "Devices", description: "Tenant-scoped relay device provisioning and control" },
    { name: "Schedules", description: "Tenant-scoped device automation schedules" },
    { name: "Telemetry", description: "Tenant-scoped energy summaries and activity logs" },
  ],
  paths: {
    ...common.paths,
    ...auth.paths,
    ...users.paths,
    ...buildings.paths,
    ...nodes.paths,
    ...devices.paths,
    ...schedules.paths,
    ...telemetry.paths,
  },
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
        description: "Enter the access token returned by POST /auth/login.",
      },
    },
    schemas: {
      ...common.schemas,
      ...auth.schemas,
      ...users.schemas,
      ...buildings.schemas,
      ...nodes.schemas,
      ...devices.schemas,
      ...schedules.schemas,
      ...telemetry.schemas,
    },
  },
};
