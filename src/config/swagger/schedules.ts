import {
  schemaRef,
  successResponse,
  errorResponse,
  pathParameter,
  queryParameter,
  jsonRequestBody,
  operation,
  genericFailureResponses,
  successOrFailure,
} from "./helpers";

export const paths = {
  "/schedules": {
    get: operation(
      "Schedules",
      "List schedules for a building",
      successOrFailure(
        { type: "array", items: schemaRef("ScheduleWithDevice") },
        "Schedule list",
      ),
      [
        queryParameter(
          "buildingId",
          "Building record ID",
          { type: "string", minLength: 1 },
          true,
          "clbuilding123",
        ),
      ],
    ),
    post: operation(
      "Schedules",
      "Create an automation schedule",
      {
        "201": successResponse("Schedule created", schemaRef("Schedule")),
        "400": errorResponse("Request validation failed"),
        "401": errorResponse("Authentication required"),
        "403": errorResponse("User is not assigned to the device's building"),
        "404": errorResponse("Device not found"),
        ...genericFailureResponses,
      },
      [],
      jsonRequestBody("Schedule details", "CreateScheduleInput", {
        deviceId: "cldevice123",
        name: "Weekday lobby lights",
        actionState: "ON",
        timeOfDay: "08:00",
        daysOfWeek: [1, 2, 3, 4, 5],
        isEnabled: true,
      }),
    ),
  },
  "/schedules/{id}": {
    patch: operation(
      "Schedules",
      "Update schedule parameters or enabled state",
      {
        "200": successResponse("Schedule updated", schemaRef("Schedule")),
        "400": errorResponse("Request validation failed"),
        "401": errorResponse("Authentication required"),
        "403": errorResponse("User is not assigned to the schedule's building"),
        "404": errorResponse("Schedule not found"),
        ...genericFailureResponses,
      },
      [pathParameter("id", "Schedule record ID")],
      jsonRequestBody("One or more schedule fields", "UpdateScheduleInput", {
        isEnabled: false,
      }),
    ),
    delete: operation(
      "Schedules",
      "Delete a schedule",
      {
        "200": successResponse("Schedule deleted", schemaRef("DeletedResource")),
        "400": errorResponse("Invalid schedule identifier"),
        "401": errorResponse("Authentication required"),
        "403": errorResponse("User is not assigned to the schedule's building"),
        "404": errorResponse("Schedule not found"),
        ...genericFailureResponses,
      },
      [pathParameter("id", "Schedule record ID")],
    ),
  },
};

export const schemas = {
  Schedule: {
    type: "object",
    required: [
      "id",
      "deviceId",
      "name",
      "actionState",
      "timeOfDay",
      "daysOfWeek",
      "isEnabled",
      "lastRunAt",
      "createdAt",
      "updatedAt",
    ],
    properties: {
      id: { type: "string" },
      deviceId: { type: "string" },
      name: { type: "string", maxLength: 80 },
      actionState: schemaRef("DeviceState"),
      timeOfDay: { type: "string", pattern: "^([01]\\d|2[0-3]):([0-5]\\d)$" },
      daysOfWeek: {
        type: "array",
        minItems: 1,
        maxItems: 7,
        uniqueItems: true,
        items: { type: "integer", minimum: 0, maximum: 6 },
      },
      isEnabled: { type: "boolean" },
      lastRunAt: { type: "string", format: "date-time", nullable: true },
      createdAt: { type: "string", format: "date-time" },
      updatedAt: { type: "string", format: "date-time" },
    },
  },
  ScheduleDevice: {
    type: "object",
    required: ["id", "name", "floor", "floorNumber", "roomZone", "category", "state"],
    properties: {
      id: { type: "string" },
      name: { type: "string" },
      floorNumber: { type: "integer" },
      floor: { type: "string" },
      roomZone: { type: "string" },
      category: schemaRef("DeviceCategory"),
      state: schemaRef("DeviceState"),
    },
  },
  ScheduleWithDevice: {
    allOf: [
      schemaRef("Schedule"),
      {
        type: "object",
        required: ["device"],
        properties: { device: schemaRef("ScheduleDevice") },
      },
    ],
  },
  CreateScheduleInput: {
    type: "object",
    required: ["deviceId", "name", "actionState", "timeOfDay", "daysOfWeek"],
    properties: {
      deviceId: { type: "string", minLength: 1 },
      name: { type: "string", minLength: 1, maxLength: 80 },
      actionState: schemaRef("DeviceState"),
      timeOfDay: { type: "string", pattern: "^([01]\\d|2[0-3]):([0-5]\\d)$" },
      daysOfWeek: {
        type: "array",
        minItems: 1,
        maxItems: 7,
        uniqueItems: true,
        items: { type: "integer", minimum: 0, maximum: 6 },
      },
      isEnabled: { type: "boolean", default: true },
    },
  },
  UpdateScheduleInput: {
    type: "object",
    minProperties: 1,
    properties: {
      name: { type: "string", minLength: 1, maxLength: 80 },
      actionState: schemaRef("DeviceState"),
      timeOfDay: { type: "string", pattern: "^([01]\\d|2[0-3]):([0-5]\\d)$" },
      daysOfWeek: {
        type: "array",
        minItems: 1,
        maxItems: 7,
        uniqueItems: true,
        items: { type: "integer", minimum: 0, maximum: 6 },
      },
      isEnabled: { type: "boolean" },
    },
  },
};
