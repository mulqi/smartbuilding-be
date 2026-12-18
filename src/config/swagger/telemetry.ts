import {
  schemaRef,
  queryParameter,
  operation,
  successOrFailure,
} from "./helpers";

export const paths = {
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

export const schemas = {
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
        required: ["id", "name", "floorNumber", "roomZone"],
        properties: {
          id: { type: "string" },
          name: { type: "string" },
          floorNumber: { type: "integer" },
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
      energyWh: { type: "number", minimum: 0 },
      kWh: { type: "number", minimum: 0 },
      avgWatt: { type: "number", minimum: 0 },
    },
  },
};
