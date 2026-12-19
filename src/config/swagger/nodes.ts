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
  "/nodes": {
    get: operation(
      "Controller Nodes",
      "List controller nodes, optionally filtered by building",
      successOrFailure(
        { type: "array", items: schemaRef("NodeListItem") },
        "Controller node list",
      ),
      [
        queryParameter(
          "buildingId",
          "Filter nodes by building record ID",
          { type: "string", minLength: 1 },
        ),
      ],
    ),
    post: operation(
      "Controller Nodes",
      "Register an ESP32 controller node (SUPER_ADMIN or BUILDING_ADMIN)",
      {
        "201": successResponse("Controller node registered", schemaRef("ControllerNode")),
        "400": errorResponse("Request validation failed"),
        "401": errorResponse("Authentication required"),
        "403": errorResponse("SUPER_ADMIN or BUILDING_ADMIN role required"),
        "404": errorResponse("Building not found"),
        "409": errorResponse("Hardware UID already exists"),
        ...genericFailureResponses,
      },
      [],
      jsonRequestBody("Controller node details", "CreateNodeInput", {
        buildingId: "clbuilding123",
        hardwareUid: "GV-ESP32-0004",
        name: "Fourth Floor Controller",
        floorNumber: 4,
        totalPorts: 16,
      }),
    ),
  },
  "/nodes/{id}": {
    patch: operation(
      "Controller Nodes",
      "Update a controller node's floor or port capacity",
      {
        "200": successResponse("Controller node updated", schemaRef("ControllerNode")),
        "400": errorResponse("Request validation failed or capacity conflicts with assigned channels"),
        "401": errorResponse("Authentication required"),
        "403": errorResponse("SUPER_ADMIN or BUILDING_ADMIN role required"),
        "404": errorResponse("Controller node not found"),
        ...genericFailureResponses,
      },
      [pathParameter("id", "Controller node record ID")],
      jsonRequestBody("Node fields to update", "UpdateNodeInput", {
        floorNumber: 2,
        totalPorts: 8,
      }),
    ),
    put: operation(
      "Controller Nodes",
      "Update a controller node's floor or port capacity",
      {
        "200": successResponse("Controller node updated", schemaRef("ControllerNode")),
        "400": errorResponse("Request validation failed or capacity conflicts with assigned channels"),
        "401": errorResponse("Authentication required"),
        "403": errorResponse("SUPER_ADMIN or BUILDING_ADMIN role required"),
        "404": errorResponse("Controller node not found"),
        ...genericFailureResponses,
      },
      [pathParameter("id", "Controller node record ID")],
      jsonRequestBody("Node fields to update", "UpdateNodeInput"),
    ),
    delete: operation(
      "Controller Nodes",
      "Delete a controller node in scope (SUPER_ADMIN or BUILDING_ADMIN)",
      {
        "200": successResponse("Controller node deleted", schemaRef("DeletedResource")),
        "400": errorResponse("Invalid node identifier"),
        "401": errorResponse("Authentication required"),
        "403": errorResponse("SUPER_ADMIN or BUILDING_ADMIN role required"),
        "404": errorResponse("Controller node not found"),
        ...genericFailureResponses,
      },
      [pathParameter("id", "Controller node record ID")],
    ),
  },
};

export const schemas = {
  ControllerNode: {
    type: "object",
    required: [
      "id",
      "buildingId",
      "hardwareUid",
      "name",
      "floor", "floorNumber",
      "totalPorts",
      "isOnline",
      "ipAddress",
      "wifiRssi",
      "lastSeenAt",
      "createdAt",
      "updatedAt",
    ],
    properties: {
      id: { type: "string" },
      buildingId: { type: "string" },
      hardwareUid: { type: "string", maxLength: 64 },
      name: { type: "string", maxLength: 100 },
      floor: { type: "string" },
      floorNumber: { type: "integer", minimum: 0, maximum: 32767 },
      totalPorts: { type: "integer", minimum: 1, maximum: 32 },
      isOnline: { type: "boolean" },
      ipAddress: { type: "string", nullable: true, maxLength: 45 },
      wifiRssi: { type: "integer", nullable: true },
      lastSeenAt: { type: "string", format: "date-time", nullable: true },
      createdAt: { type: "string", format: "date-time" },
      updatedAt: { type: "string", format: "date-time" },
    },
  },
  NodeListItem: {
    allOf: [
      schemaRef("ControllerNode"),
      {
        type: "object",
        required: ["_count"],
        properties: {
          meter: { nullable: true, allOf: [schemaRef("MeterUpdatedEvent")] },
          _count: {
            type: "object",
            required: ["devices"],
            properties: { devices: { type: "integer", minimum: 0 } },
          },
        },
      },
    ],
  },
  CreateNodeInput: {
    type: "object",
    required: ["buildingId", "hardwareUid", "name"],
    anyOf: [{ required: ["floor"] }, { required: ["floorNumber"] }],
    properties: {
      buildingId: { type: "string", minLength: 1 },
      hardwareUid: {
        type: "string",
        minLength: 1,
        maxLength: 64,
        pattern: "^[A-Za-z0-9._:-]+$",
      },
      name: { type: "string", minLength: 1, maxLength: 100 },
      floor: { type: "string" },
      floorNumber: { type: "integer", minimum: 0, maximum: 32767 },
      totalPorts: { type: "integer", minimum: 1, maximum: 32, default: 16 },
    },
  },
  UpdateNodeInput: {
    type: "object",
    minProperties: 1,
    properties: {
      floor: { type: "string" },
      floorNumber: { type: "integer", minimum: 0, maximum: 32767 },
      totalPorts: { type: "integer", minimum: 1, maximum: 32 },
    },
  },
};
