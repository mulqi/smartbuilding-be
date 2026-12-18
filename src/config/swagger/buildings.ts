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

const updateBuilding = operation(
  "Buildings",
  "Update a building (BUILDING_ADMIN can change name, photos and floors of their assigned building)",
  {
    "200": successResponse("Building updated", schemaRef("Building")),
    "400": errorResponse("Request validation failed"),
    "401": errorResponse("Authentication required"),
    "403": errorResponse("Insufficient building permissions"),
    "404": errorResponse("Building not found"),
    "409": errorResponse("Duplicate code, stale update or FLOOR_IN_USE (device, node and active schedule counts)"),
    "413": errorResponse("Photo or JSON body too large"),
    ...genericFailureResponses,
  },
  [pathParameter("id", "Building record ID")],
  jsonRequestBody("Building fields to update", "UpdateBuildingInput"),
);

export const paths = {
  "/buildings": {
    get: operation(
      "Buildings",
      "List all buildings for SUPER_ADMIN or the assigned building for other roles",
      successOrFailure(
        { type: "array", items: schemaRef("BuildingListItem") },
        "Building list",
      ),
    ),
    post: operation(
      "Buildings",
      "Create a building (SUPER_ADMIN only)",
      {
        "201": successResponse("Building created", schemaRef("Building")),
        "400": errorResponse("Request validation failed"),
        "401": errorResponse("Authentication required"),
        "403": errorResponse("SUPER_ADMIN role required"),
        "409": errorResponse("Building code already exists"),
        "413": errorResponse("Photo or JSON body too large"),
        ...genericFailureResponses,
      },
      [],
      jsonRequestBody("Building details", "CreateBuildingInput", {
        code: "GARDA-ANNEX",
        name: "GardaVolt Annex",
        address: "Jakarta, Indonesia",
        timezone: "Asia/Jakarta",
      }),
    ),
  },
  "/buildings/{id}/photos": {
    get: operation(
      "Buildings",
      "List photo paths relative to the API base",
      {
        ...successOrFailure(schemaRef("BuildingPhotos"), "Photo paths by floor"),
        "404": errorResponse("Building outside assigned scope"),
      },
      [
        pathParameter("id", "Building record ID"),
        queryParameter("cover", "Use 1 for the cover only", { type: "string", enum: ["0", "1"] }),
      ],
    ),
  },
  "/buildings/{id}/photos/{key}": {
    get: operation(
      "Buildings",
      "Download an assigned building or floor photo",
      {
        "200": {
          description: "Private WebP image, cached for up to five minutes",
          content: { "image/webp": { schema: { type: "string", format: "binary" } } },
        },
        "400": errorResponse("Invalid photo key"),
        "401": errorResponse("Authentication required"),
        "403": errorResponse("Building assignment required"),
        "404": errorResponse("Photo unavailable or outside assigned scope"),
        ...genericFailureResponses,
      },
      [pathParameter("id", "Building record ID"), pathParameter("key", "UUID with .webp extension")],
    ),
  },
  "/buildings/{id}": {
    patch: updateBuilding,
    put: updateBuilding,
    delete: operation(
      "Buildings",
      "Delete a building and its resources (SUPER_ADMIN only)",
      {
        "200": successResponse("Building deleted", schemaRef("DeletedResource")),
        "401": errorResponse("Authentication required"),
        "403": errorResponse("SUPER_ADMIN role required"),
        "404": errorResponse("Building not found"),
        ...genericFailureResponses,
      },
      [pathParameter("id", "Building record ID")],
    ),
  },
  "/buildings/{buildingId}/overview": {
    get: operation(
      "Buildings",
      "Get metrics and devices for an accessible building, grouped by floor",
      {
        "200": successResponse("Building overview", schemaRef("BuildingOverview")),
        "400": errorResponse("Invalid building identifier"),
        "401": errorResponse("Authentication required"),
        "403": errorResponse("User is not assigned to a building"),
        "404": errorResponse("Building not found"),
        ...genericFailureResponses,
      },
      [pathParameter("buildingId", "Building record ID")],
    ),
  },
};

export const schemas = {
  CreateBuildingInput: {
    type: "object",
    required: ["code", "name"],
    properties: {
      photos: schemaRef("PhotoChanges"),
      floors: { type: "array", items: { type: "string" } },
      code: {
        type: "string",
        minLength: 1,
        maxLength: 32,
        pattern: "^[A-Za-z0-9._-]+$",
      },
      name: { type: "string", minLength: 1, maxLength: 100 },
      address: { type: "string", maxLength: 255, nullable: true },
      timezone: {
        type: "string",
        minLength: 1,
        maxLength: 50,
        default: "Asia/Jakarta",
        description: "Valid IANA timezone identifier, for example Asia/Jakarta or Europe/London.",
      },
    },
  },
  BuildingPhotos: {
    type: "object",
    description: "Empty key for the cover. Missing keys use the default illustration.",
    additionalProperties: { type: "string" },
    example: { "": "/buildings/hq/photos/877f8ba6-0620-4828-9b0e-f362a74da461.webp" },
  },
  PhotoChanges: {
    type: "array",
    minItems: 1,
    description: "Upload changed photos with POST, PATCH or PUT. One entry per target. Maximum JSON body 8 MiB.",
    items: {
      type: "object",
      additionalProperties: false,
      required: ["floor", "data"],
      properties: {
        floor: { type: "string", maxLength: 100, description: "Empty for cover, otherwise the final floor name" },
        filename: { type: "string", description: "Optional converted filename ending in .webp" },
        data: {
          type: "string",
          nullable: true,
          description: "Static data:image/webp;base64,... up to 1 MiB decoded and 16 MP, or null to reset",
        },
      },
    },
  },
  UpdateBuildingInput: {
    type: "object",
    minProperties: 1,
    properties: {
      expectedUpdatedAt: { type: "string", format: "date-time" },
      photos: schemaRef("PhotoChanges"),
      removedFloors: {
        type: "array", minItems: 1, uniqueItems: true,
        items: { type: "string", minLength: 1, maxLength: 100 },
        description: "Original labels to remove alongside floors. Required for BUILDING_ADMIN removals within the assigned building. Occupied floors return 409 by default.",
      },
      moveToFloor: {
        type: "string", minLength: 1, maxLength: 100,
        description: "SUPER_ADMIN only. With removedFloors, relocate nodes and devices to this final floor, preserving schedules and history.",
      },
      floors: {
        type: "array", minItems: 1, uniqueItems: true,
        items: { type: "string", minLength: 1, maxLength: 100 },
      },
      code: {
        type: "string",
        minLength: 1,
        maxLength: 32,
        pattern: "^[A-Za-z0-9._-]+$",
      },
      name: { type: "string", minLength: 1, maxLength: 100 },
      address: { type: "string", maxLength: 255, nullable: true },
      timezone: {
        type: "string",
        minLength: 1,
        maxLength: 50,
        description: "Valid IANA timezone identifier, for example Asia/Jakarta or Europe/London.",
      },
    },
  },
  Building: {
    type: "object",
    required: ["id", "code", "name", "address", "timezone", "createdAt", "updatedAt"],
    properties: {
      floors: {
        type: "array", minItems: 1, uniqueItems: true,
        items: { type: "string", minLength: 1, maxLength: 100 },
      },
      id: { type: "string" },
      code: { type: "string", maxLength: 32 },
      name: { type: "string", maxLength: 100 },
      address: { type: "string", nullable: true },
      timezone: { type: "string", example: "Asia/Jakarta" },
      createdAt: { type: "string", format: "date-time" },
      updatedAt: { type: "string", format: "date-time" },
    },
  },
  BuildingListItem: {
    allOf: [
      schemaRef("Building"),
      {
        type: "object",
        required: ["_count"],
        properties: {
          _count: {
            type: "object",
            required: ["nodes", "devices"],
            properties: {
              nodes: { type: "integer", minimum: 0 },
              devices: { type: "integer", minimum: 0 },
            },
          },
        },
      },
    ],
  },
  OverviewNode: {
    type: "object",
    required: ["id", "isOnline"],
    properties: {
      id: { type: "string" },
      isOnline: { type: "boolean" },
    },
  },
  BuildingSummary: {
    type: "object",
    required: ["totalDevices", "activeDevices", "onlineNodes", "totalCurrentWatts"],
    properties: {
      totalDevices: { type: "integer", minimum: 0 },
      activeDevices: { type: "integer", minimum: 0 },
      onlineNodes: { type: "integer", minimum: 0 },
      totalCurrentWatts: { type: "number", minimum: 0 },
    },
  },
  FloorDeviceGroup: {
    type: "object",
    required: ["floor", "floorNumber", "devices"],
    properties: {
      floor: { type: "string", minLength: 1 },
      floorNumber: { type: "integer", minimum: 0 },
      devices: { type: "array", items: schemaRef("DeviceWithNode") },
    },
  },
  BuildingOverview: {
    allOf: [
      schemaRef("Building"),
      {
        type: "object",
        required: ["nodes", "devices", "summary", "floors"],
        properties: {
          nodes: { type: "array", items: schemaRef("OverviewNode") },
          devices: { type: "array", items: schemaRef("DeviceWithNode") },
          summary: schemaRef("BuildingSummary"),
          floors: { type: "array", items: schemaRef("FloorDeviceGroup") },
        },
      },
    ],
  },
};
