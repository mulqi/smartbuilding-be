import {
  schemaRef,
  queryParameter,
  operation,
  successOrFailure,
} from "./helpers";

export const paths = {
  "/telemetry/history": {
    get: operation(
      "Telemetry", "Get ten-second slots including missing samples",
      successOrFailure({ type: "array", items: schemaRef("TelemetryPoint") }, "Meter history"),
      [
        queryParameter("buildingId", "Building ID", { type: "string" }, true),
        queryParameter("range", "History window", { type: "string", enum: ["15m", "1h"] }, true),
        queryParameter("nodeId", "Filter by controller ID", { type: "string" }),
      ],
    ),
  },
  "/telemetry/summary": {
    get: operation(
      "Telemetry",
      "Get hourly energy consumption summary",
      successOrFailure(
        { type: "array", items: schemaRef("HourlyEnergySummary") },
        "Hourly energy buckets",
        "200",
        {
          type: "object",
          required: ["hours"],
          properties: { hours: { type: "integer", minimum: 1, maximum: 720 } },
        },
      ),
      [
        queryParameter(
          "buildingId",
          "Building record ID",
          { type: "string", minLength: 1 },
          true,
          "clbuilding123",
        ),
        queryParameter(
          "hours",
          "Number of preceding hours (defaults to 24)",
          { type: "integer", minimum: 1, maximum: 720, default: 24 },
          false,
          24,
        ),
      ],
    ),
  },
  "/telemetry/logs": {
    get: operation(
      "Telemetry",
      "Get recent device activity logs",
      successOrFailure(
        { type: "array", items: schemaRef("ActivityLogWithDevice") },
        "Recent activity logs",
      ),
      [
        queryParameter(
          "buildingId",
          "Building record ID",
          { type: "string", minLength: 1 },
          true,
          "clbuilding123",
        ),
        queryParameter(
          "limit",
          "Maximum log entries (defaults to 30)",
          { type: "integer", minimum: 1, maximum: 100, default: 30 },
          false,
          30,
        ),
      ],
    ),
  },
};

const metric = { type: "number", nullable: true };
const measurements = {
  watts: metric, voltage: metric, current: metric, frequency: metric, powerFactor: metric,
  partial: { type: "boolean" }, stale: { type: "boolean" },
  alarms: { type: "array", items: { type: "string", enum: ["OVER_POWER"] } },
};

export const schemas = {
  MeterUpdatedEvent: {
    type: "object",
    required: ["buildingId", "nodeId", "sampledAt", "powerAvailable", ...Object.keys(measurements)],
    properties: {
      ...measurements, buildingId: { type: "string" }, nodeId: { type: "string" },
      sampledAt: { type: "string", format: "date-time" }, powerAvailable: { type: "boolean" },
    },
  },
  TelemetryPoint: {
    type: "object",
    required: ["timestamp", ...Object.keys(measurements)],
    properties: {
      ...measurements, timestamp: { type: "integer", format: "int64", nullable: true, description: "Unix ms" },
      recordedAt: { type: "string", format: "date-time", nullable: true },
      powerW: metric, voltageV: metric, currentA: metric, frequencyHz: metric,
    },
  },
  ActivityLogWithDevice: {
    type: "object",
    required: ["id", "deviceId", "state", "source", "note", "createdAt", "device"],
    properties: {
      id: { type: "string" },
      deviceId: { type: "string" },
      state: schemaRef("DeviceState"),
      source: schemaRef("TriggerSource"),
      note: { type: "string", nullable: true, maxLength: 160 },
      createdAt: { type: "string", format: "date-time" },
      device: {
        type: "object",
        required: ["id", "name", "floor", "roomZone"],
        properties: {
          id: { type: "string" },
          name: { type: "string" },
          floor: { type: "string" },
          roomZone: { type: "string" },
        },
      },
    },
  },
  HourlyEnergySummary: {
    type: "object",
    required: ["recordedHour", "energyWh", "kWh", "avgWatt"],
    properties: {
      recordedHour: { type: "string", format: "date-time" },
      energyWh: metric,
      kWh: metric,
      avgWatt: metric, avgCurrentA: metric, partial: { type: "boolean" },
    },
  },
};
