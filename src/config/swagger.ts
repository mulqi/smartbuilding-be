type JsonValue = string | number | boolean | null | JsonObject | JsonValue[];

interface JsonObject {
  [key: string]: JsonValue;
}

const schemaRef = (name: string): JsonObject => ({
  $ref: `#/components/schemas/${name}`,
});

function successResponse(
  description: string,
  dataSchema: JsonObject,
  metaSchema?: JsonObject,
): JsonObject {
  const properties: JsonObject = {
    success: { type: "boolean", enum: [true] },
    data: dataSchema,
  };
  if (metaSchema) properties.meta = metaSchema;

  return {
    description,
    content: {
      "application/json": {
        schema: {
          type: "object",
          required: ["success", "data"],
          properties,
        },
      },
    },
  };
}

function errorResponse(description: string): JsonObject {
  return {
    description,
    content: {
      "application/json": {
        schema: schemaRef("ErrorResponse"),
      },
    },
  };
}

function pathParameter(name: string, description: string): JsonObject {
  return {
    name,
    in: "path",
    required: true,
    description,
    schema: { type: "string", minLength: 1 },
  };
}

function queryParameter(
  name: string,
  description: string,
  schema: JsonObject,
  required = false,
  example?: JsonValue,
): JsonObject {
  const parameter: JsonObject = { name, in: "query", required, description, schema };
  if (example !== undefined) parameter.example = example;
  return parameter;
}

function jsonRequestBody(
  description: string,
  schemaName: string,
  example?: JsonObject,
): JsonObject {
  const mediaType: JsonObject = { schema: schemaRef(schemaName) };
  if (example) mediaType.example = example;
  return {
    required: true,
    description,
    content: { "application/json": mediaType },
  };
}

function operation(
  tag: string,
  summary: string,
  responses: JsonObject,
  parameters: JsonObject[] = [],
  requestBody?: JsonObject,
  secured = true,
): JsonObject {
  const definition: JsonObject = { tags: [tag], summary, responses };
  if (parameters.length > 0) definition.parameters = parameters;
  if (requestBody) definition.requestBody = requestBody;
  if (secured) definition.security = [{ bearerAuth: [] }];
  return definition;
}

const genericFailureResponses = {
  "429": errorResponse("Request rate limit exceeded"),
  "500": errorResponse("Unexpected server error"),
};

const successOrFailure = (
  dataSchema: JsonObject,
  description: string,
  statusCode = "200",
  metaSchema?: JsonObject,
): JsonObject => ({
  [statusCode]: successResponse(description, dataSchema, metaSchema),
  "400": errorResponse("Request validation failed"),
  "401": errorResponse("Authentication required"),
  "403": errorResponse("User is not permitted to access this scope"),
  ...genericFailureResponses,
});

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
    "/health": {
      get: operation("Health", "Check API and dependency health", {
        "200": successResponse("Health information", schemaRef("HealthStatus")),
        ...genericFailureResponses,
      }, [], undefined, false),
    },
    "/auth/login": {
      post: operation(
        "Authentication",
        "Authenticate a user and issue a JWT access token",
        {
          "200": successResponse("Access token and user profile", schemaRef("LoginResult")),
          "400": errorResponse("Request validation failed"),
          "401": errorResponse("Invalid username or password"),
          ...genericFailureResponses,
        },
        [],
        jsonRequestBody("Username and password", "LoginInput"),
        false,
      ),
    },
    "/auth/reset-password": {
      post: operation(
        "Authentication",
        "Reset a password using the account's Recovery PIN",
        {
          "200": successResponse("Password reset", schemaRef("PasswordResetResult")),
          "400": errorResponse("Request validation failed or Recovery PIN is invalid"),
          ...genericFailureResponses,
        },
        [],
        jsonRequestBody("Username, Recovery PIN, and matching new passwords", "ResetPasswordInput"),
        false,
      ),
    },
    "/auth/me": {
      get: operation("Authentication", "Get the authenticated user's profile", {
        "200": successResponse("Current user profile", schemaRef("UserProfile")),
        "401": errorResponse("Authentication required"),
        ...genericFailureResponses,
      }),
    },
    "/auth/logout": {
      post: operation("Authentication", "Record logout for the authenticated user", {
        "200": successResponse("Logout recorded", schemaRef("LogoutResult")),
        "401": errorResponse("Authentication required"),
        ...genericFailureResponses,
      }),
    },
    "/users/me": {
      patch: operation(
        "Users",
        "Update the authenticated user's name or username",
        {
          "200": successResponse("Updated user profile", schemaRef("UserProfile")),
          "400": errorResponse("Request validation failed"),
          "401": errorResponse("Authentication required"),
          "409": errorResponse("Username is already in use"),
          ...genericFailureResponses,
        },
        [],
        jsonRequestBody("Profile fields to update", "UpdateOwnProfileInput"),
      ),
    },
    "/users/me/password": {
      patch: operation(
        "Users",
        "Change the authenticated user's password",
        {
          "200": successResponse("Password updated", schemaRef("PasswordUpdatedResult")),
          "400": errorResponse("Current password is incorrect or password confirmation does not match"),
          "401": errorResponse("Authentication required"),
          ...genericFailureResponses,
        },
        [],
        jsonRequestBody("Current password, new password, and confirmation", "ChangePasswordInput"),
      ),
    },
    "/users/me/verify-password": {
      post: operation(
        "Users",
        "Verify the authenticated user's current password without treating a mismatch as an API error",
        {
          "200": successResponse("Password verification result", schemaRef("PasswordVerificationResult")),
          "400": errorResponse("Request validation failed"),
          "401": errorResponse("Authentication required"),
          ...genericFailureResponses,
        },
        [],
        jsonRequestBody("Current password to verify", "VerifyPasswordInput"),
      ),
    },
    "/users/me/recovery-pin": {
      post: operation(
        "Users",
        "Set or update the authenticated user's six-digit Recovery PIN",
        {
          "200": successResponse("Recovery PIN updated", schemaRef("RecoveryPinUpdatedResult")),
          "400": errorResponse("Current password is incorrect or Recovery PIN is invalid"),
          "401": errorResponse("Authentication required"),
          ...genericFailureResponses,
        },
        [],
        jsonRequestBody("Current password and new six-digit Recovery PIN", "SetRecoveryPinInput"),
      ),
    },
    "/users": {
      get: operation("Users", "List users (SUPER_ADMIN or BUILDING_ADMIN)", {
        "200": successResponse("User list", {
          type: "array",
          items: schemaRef("UserProfile"),
        }),
        "401": errorResponse("Authentication required"),
        "403": errorResponse("SUPER_ADMIN or BUILDING_ADMIN role required"),
        ...genericFailureResponses,
      }),
      post: operation(
        "Users",
        "Create a user. BUILDING_ADMIN can create OPERATOR users only in their building.",
        {
          "201": successResponse("User created", schemaRef("UserProfile")),
          "400": errorResponse("Request validation failed"),
          "401": errorResponse("Authentication required"),
          "403": errorResponse("Role is not permitted for this administrator"),
          "404": errorResponse("Building not found"),
          "409": errorResponse("Username is already in use"),
          ...genericFailureResponses,
        },
        [],
        jsonRequestBody("New user details", "CreateUserInput"),
      ),
    },
    "/users/{id}": {
      patch: operation(
        "Users",
        "Update a user (SUPER_ADMIN globally, BUILDING_ADMIN for operators in their building)",
        {
          "200": successResponse("User updated", schemaRef("UserProfile")),
          "400": errorResponse("Request validation failed"),
          "401": errorResponse("Authentication required"),
          "403": errorResponse("User is outside the administrator's permitted scope"),
          "404": errorResponse("User or building not found"),
          "409": errorResponse("Username is already in use"),
          ...genericFailureResponses,
        },
        [pathParameter("id", "User record ID")],
        jsonRequestBody("Fields to update", "UpdateUserInput"),
      ),
      delete: operation(
        "Users",
        "Delete a user (SUPER_ADMIN globally, BUILDING_ADMIN for operators in their building)",
        {
          "200": successResponse("User deleted", schemaRef("DeletedResource")),
          "400": errorResponse("An administrator cannot delete their own account"),
          "401": errorResponse("Authentication required"),
          "403": errorResponse("User is outside the administrator's permitted scope"),
          "404": errorResponse("User not found"),
          ...genericFailureResponses,
        },
        [pathParameter("id", "User record ID")],
      ),
    },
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
      get: operation("Buildings", "Get building and floor photos (cover=1 for building only)", {
        "200": successResponse("WebP data URLs by floor, empty key for building", {
          type: "object", additionalProperties: { type: "string" },
        }),
        ...genericFailureResponses,
      }, [pathParameter("id", "Building record ID")]),
    },
    "/buildings/{id}": {
      patch: operation(
        "Buildings",
        "Update a building (BUILDING_ADMIN can change name, photos and floors of their assigned building)",
        {
          "200": successResponse("Building updated", schemaRef("Building")),
          "400": errorResponse("Request validation failed"),
          "401": errorResponse("Authentication required"),
          "403": errorResponse("Insufficient building permissions"),
          "404": errorResponse("Building not found"),
          "409": errorResponse("Building code already exists"),
          ...genericFailureResponses,
        },
        [pathParameter("id", "Building record ID")],
        jsonRequestBody("Building fields to update", "UpdateBuildingInput"),
      ),
      put: operation(
        "Buildings",
        "Update a building (BUILDING_ADMIN can change name, photos and floors of their assigned building)",
        {
          "200": successResponse("Building updated", schemaRef("Building")),
          "400": errorResponse("Request validation failed"),
          "401": errorResponse("Authentication required"),
          "403": errorResponse("Insufficient building permissions"),
          "404": errorResponse("Building not found"),
          "409": errorResponse("Building code already exists"),
          ...genericFailureResponses,
        },
        [pathParameter("id", "Building record ID")],
        jsonRequestBody("Building fields to update", "UpdateBuildingInput"),
      ),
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
          totalPorts: 4,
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
    "/devices": {
      get: operation(
        "Devices",
        "List devices with optional building, floor, and category filters",
        successOrFailure(
          { type: "array", items: schemaRef("DeviceWithNode") },
          "Device list",
        ),
        [
          queryParameter(
            "buildingId",
            "Filter by building record ID",
            { type: "string", minLength: 1 },
          ),
          queryParameter(
            "floor",
            "Filter by the device's floor label",
            { type: "string", minLength: 1 },
          ),
          queryParameter(
            "category",
            "Filter by device category",
            { type: "string", enum: ["LIGHTING", "HVAC", "POWER_OUTLET", "SECURITY", "OTHER"] },
            false,
            "LIGHTING",
          ),
        ],
      ),
      post: operation(
        "Devices",
        "Provision a device in scope (SUPER_ADMIN or BUILDING_ADMIN)",
        {
          "201": successResponse("Device created", schemaRef("Device")),
          "400": errorResponse("Invalid device data, channel, or floor"),
          "401": errorResponse("Authentication required"),
          "403": errorResponse("SUPER_ADMIN or BUILDING_ADMIN role required"),
          "404": errorResponse("Building or controller node not found"),
          "409": errorResponse("Channel is already assigned on this node"),
          ...genericFailureResponses,
        },
        [],
        jsonRequestBody("Device provisioning details", "CreateDeviceInput", {
          buildingId: "clbuilding123",
          nodeId: "clnode123",
          channel: 1,
          name: "Lobby Downlights",
          roomZone: "Main Lobby",
          floor: "Floor 1",
          category: "LIGHTING",
          ratedWatt: 180,
        }),
      ),
    },
    "/devices/{id}": {
      patch: operation(
        "Devices",
        "Update device metadata (SUPER_ADMIN or BUILDING_ADMIN)",
        {
          "200": successResponse("Device updated", schemaRef("Device")),
          "400": errorResponse("Request validation failed"),
          "401": errorResponse("Authentication required"),
          "403": errorResponse("SUPER_ADMIN or BUILDING_ADMIN role required"),
          "404": errorResponse("Device not found"),
          ...genericFailureResponses,
        },
        [pathParameter("id", "Device record ID")],
        jsonRequestBody("One or more device metadata fields", "UpdateDeviceInput", {
          name: "Reception Lighting",
          roomZone: "Reception",
          floor: "Floor 2",
          floorNumber: 2,
          category: "LIGHTING",
          ratedWatt: 90,
        }),
      ),
      put: operation(
        "Devices",
        "Update device metadata (SUPER_ADMIN or BUILDING_ADMIN)",
        {
          "200": successResponse("Device updated", schemaRef("Device")),
          "400": errorResponse("Request validation failed"),
          "401": errorResponse("Authentication required"),
          "403": errorResponse("SUPER_ADMIN or BUILDING_ADMIN role required"),
          "404": errorResponse("Device not found"),
          ...genericFailureResponses,
        },
        [pathParameter("id", "Device record ID")],
        jsonRequestBody("One or more device metadata fields", "UpdateDeviceInput"),
      ),
      delete: operation(
        "Devices",
        "Delete a device in scope (SUPER_ADMIN or BUILDING_ADMIN)",
        {
          "200": successResponse("Device deleted", schemaRef("DeletedResource")),
          "400": errorResponse("Invalid device identifier"),
          "401": errorResponse("Authentication required"),
          "403": errorResponse("SUPER_ADMIN or BUILDING_ADMIN role required"),
          "404": errorResponse("Device not found"),
          ...genericFailureResponses,
        },
        [pathParameter("id", "Device record ID")],
      ),
    },
    "/devices/{id}/toggle": {
      post: operation(
        "Devices",
        "Persist device state, then publish an MQTT command",
        {
          "200": successResponse("Device state command result", schemaRef("ToggleResult")),
          "400": errorResponse("Request validation failed"),
          "401": errorResponse("Authentication required"),
          "403": errorResponse("User is not assigned to the device's building"),
          "404": errorResponse("Device not found"),
          ...genericFailureResponses,
        },
        [pathParameter("id", "Device record ID")],
        jsonRequestBody("Desired relay state", "ToggleDeviceInput", { state: "ON" }),
      ),
      patch: operation(
        "Devices",
        "Persist device state, then publish an MQTT command",
        {
          "200": successResponse("Device state command result", schemaRef("ToggleResult")),
          "400": errorResponse("Request validation failed"),
          "401": errorResponse("Authentication required"),
          "403": errorResponse("User is not assigned to the device's building"),
          "404": errorResponse("Device not found"),
          ...genericFailureResponses,
        },
        [pathParameter("id", "Device record ID")],
        jsonRequestBody("Desired relay state", "ToggleDeviceInput", { state: "ON" }),
      ),
    },
    "/devices/bulk-toggle": {
      post: operation(
        "Devices",
        "Persist state for multiple devices and report MQTT publication per device",
        {
          "200": successResponse("Bulk device state command results", {
            type: "array",
            items: schemaRef("ToggleResult"),
          }),
          "400": errorResponse("Request validation failed"),
          "401": errorResponse("Authentication required"),
          "404": errorResponse("One or more devices were not found"),
          ...genericFailureResponses,
        },
        [],
        jsonRequestBody("Device IDs and desired state", "BulkToggleDevicesInput", {
          deviceIds: ["cldevice123", "cldevice456"],
          state: "ON",
        }),
      ),
    },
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
      ErrorResponse: {
        type: "object",
        required: ["success", "error"],
        properties: {
          success: { type: "boolean", enum: [false] },
          error: {
            type: "object",
            required: ["code", "message"],
            properties: {
              code: { type: "string" },
              message: { type: "string" },
              details: {
                oneOf: [
                  {
                    type: "array",
                    items: { type: "object", additionalProperties: true },
                  },
                  { type: "object", additionalProperties: true },
                ],
              },
            },
          },
        },
      },
      HealthStatus: {
        type: "object",
        required: ["uptimeSeconds", "postgres", "mqtt"],
        properties: {
          uptimeSeconds: { type: "number", minimum: 0 },
          postgres: {
            type: "object",
            required: ["connected"],
            properties: { connected: { type: "boolean" } },
          },
          mqtt: {
            type: "object",
            required: ["connected"],
            properties: { connected: { type: "boolean" } },
          },
        },
      },
      UserRole: {
        type: "string",
        enum: ["SUPER_ADMIN", "BUILDING_ADMIN", "OPERATOR"],
      },
      UserProfile: {
        type: "object",
        required: [
          "id",
          "name",
          "username",
          "role",
          "isActive",
          "buildingId",
          "lastLoginAt",
          "createdAt",
          "updatedAt",
          "building",
        ],
        properties: {
          id: { type: "string" },
          name: { type: "string", maxLength: 100 },
          username: { type: "string", minLength: 3, maxLength: 32, pattern: "^[a-z0-9_]+$" },
          role: schemaRef("UserRole"),
          isActive: { type: "boolean" },
          buildingId: { type: "string", nullable: true },
          lastLoginAt: { type: "string", format: "date-time", nullable: true },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
          building: {
            type: "object",
            nullable: true,
            required: ["id", "code", "name"],
            properties: {
              id: { type: "string" },
              code: { type: "string" },
              name: { type: "string" },
            },
          },
        },
      },
      LoginResult: {
        type: "object",
        required: ["token", "user"],
        properties: {
          token: { type: "string", description: "Signed JWT access token" },
          user: schemaRef("UserProfile"),
        },
      },
      LogoutResult: {
        type: "object",
        required: ["loggedOut"],
        properties: { loggedOut: { type: "boolean", enum: [true] } },
      },
      PasswordUpdatedResult: {
        type: "object",
        required: ["passwordUpdated"],
        properties: { passwordUpdated: { type: "boolean", enum: [true] } },
      },
      PasswordVerificationResult: {
        type: "object",
        required: ["valid"],
        properties: { valid: { type: "boolean" } },
      },
      PasswordResetResult: {
        type: "object",
        required: ["passwordReset"],
        properties: { passwordReset: { type: "boolean", enum: [true] } },
      },
      RecoveryPinUpdatedResult: {
        type: "object",
        required: ["recoveryPinUpdated"],
        properties: { recoveryPinUpdated: { type: "boolean", enum: [true] } },
      },
      LoginInput: {
        type: "object",
        required: ["username", "password"],
        properties: {
          username: { type: "string", minLength: 3, maxLength: 32, pattern: "^[a-z0-9_]+$" },
          password: { type: "string", minLength: 1, maxLength: 72, writeOnly: true },
        },
      },
      StrongPassword: {
        type: "string",
        minLength: 8,
        maxLength: 72,
        pattern: "^(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9]).+$",
        writeOnly: true,
        description: "At least 8 characters with uppercase, lowercase, and numeric characters.",
      },
      ChangePasswordInput: {
        type: "object",
        required: ["currentPassword", "newPassword", "confirmPassword"],
        properties: {
          currentPassword: { type: "string", minLength: 1, maxLength: 72, writeOnly: true },
          newPassword: schemaRef("StrongPassword"),
          confirmPassword: { type: "string", minLength: 8, maxLength: 72, writeOnly: true },
        },
      },
      VerifyPasswordInput: {
        type: "object",
        required: ["currentPassword"],
        properties: {
          currentPassword: { type: "string", minLength: 1, maxLength: 72, writeOnly: true },
        },
      },
      ResetPasswordInput: {
        type: "object",
        required: ["username", "recoveryPin", "newPassword", "confirmPassword"],
        properties: {
          username: { type: "string", minLength: 3, maxLength: 32, pattern: "^[a-z0-9_]+$" },
          recoveryPin: { type: "string", pattern: "^\\d{6}$", writeOnly: true },
          newPassword: schemaRef("StrongPassword"),
          confirmPassword: { type: "string", minLength: 8, maxLength: 72, writeOnly: true },
        },
      },
      SetRecoveryPinInput: {
        type: "object",
        required: ["currentPassword", "recoveryPin"],
        properties: {
          currentPassword: { type: "string", minLength: 1, maxLength: 72, writeOnly: true },
          recoveryPin: { type: "string", pattern: "^\\d{6}$", writeOnly: true },
        },
      },
      UpdateOwnProfileInput: {
        type: "object",
        minProperties: 1,
        properties: {
          name: { type: "string", minLength: 1, maxLength: 100 },
          username: { type: "string", minLength: 3, maxLength: 32, pattern: "^[a-z0-9_]+$" },
        },
      },
      CreateUserInput: {
        type: "object",
        required: ["name", "username", "password"],
        properties: {
          name: { type: "string", minLength: 1, maxLength: 100 },
          username: { type: "string", minLength: 3, maxLength: 32, pattern: "^[a-z0-9_]+$" },
          password: schemaRef("StrongPassword"),
          role: {
            allOf: [schemaRef("UserRole")],
            default: "OPERATOR",
            description: "BUILDING_ADMIN callers may create OPERATOR users only.",
          },
          buildingId: {
            type: "string",
            nullable: true,
            description: "Required for BUILDING_ADMIN and OPERATOR users; must be the caller's building for BUILDING_ADMIN callers.",
          },
        },
      },
      UpdateUserInput: {
        type: "object",
        minProperties: 1,
        description: "BUILDING_ADMIN callers may update OPERATOR users in their building only and cannot change their role or building.",
        properties: {
          name: { type: "string", minLength: 1, maxLength: 100 },
          username: { type: "string", minLength: 3, maxLength: 32, pattern: "^[a-z0-9_]+$" },
          password: {
            oneOf: [schemaRef("StrongPassword"), { type: "string", maxLength: 0 }],
            writeOnly: true,
            description: "Optional password reset. An empty string is ignored.",
          },
          role: schemaRef("UserRole"),
          isActive: { type: "boolean" },
          buildingId: { type: "string", nullable: true },
        },
      },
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
      PhotoChanges: {
        type: "array",
        items: { type: "object", required: ["floor", "data"], properties: {
          floor: { type: "string", description: "Empty for building cover" },
          data: { type: "string", nullable: true, description: "WebP data URL or null to reset" },
        } },
      },
      UpdateBuildingInput: {
        type: "object",
        minProperties: 1,
        properties: {
          expectedUpdatedAt: { type: "string", format: "date-time" },
          photos: schemaRef("PhotoChanges"),
          removedFloors: { type: "array", items: { type: "string" } },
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
      ControllerNode: {
        type: "object",
        required: [
          "id",
          "buildingId",
          "hardwareUid",
          "name",
          "floorNumber",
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
              _count: {
                type: "object",
                required: ["devices"],
                properties: { devices: { type: "integer", minimum: 0 } },
              },
            },
          },
        ],
      },
      DeviceCategory: {
        type: "string",
        enum: ["LIGHTING", "HVAC", "POWER_OUTLET", "SECURITY", "OTHER"],
      },
      DeviceState: { type: "string", enum: ["ON", "OFF"] },
      TriggerSource: {
        type: "string",
        enum: ["DASHBOARD", "SCHEDULE", "PHYSICAL_SWITCH", "SYSTEM_FAILSAFE"],
      },
      Device: {
        type: "object",
        required: [
          "id",
          "buildingId",
          "nodeId",
          "channel",
          "name",
          "roomZone",
          "floor",
          "floorNumber",
          "category",
          "state",
          "ratedWatt",
          "currentWatt",
          "lastToggledAt",
          "createdAt",
          "updatedAt",
        ],
        properties: {
          id: { type: "string" },
          buildingId: { type: "string" },
          nodeId: { type: "string" },
          channel: { type: "integer", minimum: 1, maximum: 32767 },
          name: { type: "string", maxLength: 100 },
          roomZone: { type: "string", maxLength: 80 },
          floor: { type: "string", minLength: 1, maxLength: 100 },
          floorNumber: { type: "integer", minimum: 0, maximum: 32767 },
          category: schemaRef("DeviceCategory"),
          state: schemaRef("DeviceState"),
          ratedWatt: { type: "number", minimum: 0 },
          currentWatt: { type: "number", minimum: 0 },
          lastToggledAt: { type: "string", format: "date-time", nullable: true },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      DeviceNode: {
        type: "object",
        required: ["id", "name", "hardwareUid", "isOnline"],
        properties: {
          id: { type: "string" },
          name: { type: "string" },
          hardwareUid: { type: "string" },
          isOnline: { type: "boolean" },
        },
      },
      DeviceWithNode: {
        allOf: [
          schemaRef("Device"),
          {
            type: "object",
            required: ["node"],
            properties: { node: schemaRef("DeviceNode") },
          },
        ],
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
        required: ["id", "name", "floorNumber", "roomZone", "category", "state"],
        properties: {
          id: { type: "string" },
          name: { type: "string" },
          floorNumber: { type: "integer" },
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
      CreateNodeInput: {
        type: "object",
        required: ["buildingId", "hardwareUid", "name", "floorNumber"],
        properties: {
          buildingId: { type: "string", minLength: 1 },
          hardwareUid: {
            type: "string",
            minLength: 1,
            maxLength: 64,
            pattern: "^[A-Za-z0-9._:-]+$",
          },
          name: { type: "string", minLength: 1, maxLength: 100 },
          floorNumber: { type: "integer", minimum: 0, maximum: 32767 },
          totalPorts: { type: "integer", minimum: 1, maximum: 32, default: 4 },
        },
      },
      UpdateNodeInput: {
        type: "object",
        minProperties: 1,
        properties: {
          floorNumber: { type: "integer", minimum: 0, maximum: 32767 },
          totalPorts: { type: "integer", minimum: 1, maximum: 32 },
        },
      },
      CreateDeviceInput: {
        type: "object",
        required: [
          "buildingId",
          "nodeId",
          "channel",
          "name",
          "roomZone",
          "floor",
          "category",
          "ratedWatt",
        ],
        properties: {
          buildingId: { type: "string", minLength: 1 },
          nodeId: { type: "string", minLength: 1 },
          channel: { type: "integer", minimum: 1, maximum: 32767 },
          name: { type: "string", minLength: 1, maxLength: 100 },
          roomZone: { type: "string", minLength: 1, maxLength: 80 },
          floor: { type: "string", minLength: 1, maxLength: 100 },
          category: schemaRef("DeviceCategory"),
          ratedWatt: { type: "number", minimum: 0 },
        },
      },
      UpdateDeviceInput: {
        type: "object",
        minProperties: 1,
        properties: {
          name: { type: "string", minLength: 1, maxLength: 100 },
          roomZone: { type: "string", minLength: 1, maxLength: 80 },
          floor: { type: "string", minLength: 1, maxLength: 100 },
          floorNumber: { type: "integer", minimum: 0, maximum: 32767 },
          channel: { type: "integer", minimum: 1, maximum: 32767 },
          category: schemaRef("DeviceCategory"),
          ratedWatt: { type: "number", minimum: 0 },
        },
      },
      ToggleDeviceInput: {
        type: "object",
        required: ["state"],
        properties: { state: schemaRef("DeviceState") },
      },
      ToggleResult: {
        type: "object",
        required: ["id", "state", "commandPublished"],
        properties: {
          id: { type: "string" },
          state: schemaRef("DeviceState"),
          commandPublished: { type: "boolean" },
          commandError: {
            type: "object",
            required: ["code", "message"],
            properties: {
              code: { type: "string" },
              message: { type: "string" },
            },
          },
        },
      },
      BulkToggleDevicesInput: {
        type: "object",
        required: ["deviceIds", "state"],
        properties: {
          deviceIds: {
            type: "array",
            minItems: 1,
            maxItems: 100,
            uniqueItems: true,
            items: { type: "string", minLength: 1 },
          },
          state: schemaRef("DeviceState"),
        },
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
      DeletedResource: {
        type: "object",
        required: ["id"],
        properties: { id: { type: "string" } },
      },
    },
  },
};
