import {
  schemaRef,
  successResponse,
  errorResponse,
  pathParameter,
  jsonRequestBody,
  operation,
  genericFailureResponses,
} from "./helpers";

export const paths = {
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
};

export const schemas = {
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
  RecoveryPinUpdatedResult: {
    type: "object",
    required: ["recoveryPinUpdated"],
    properties: { recoveryPinUpdated: { type: "boolean", enum: [true] } },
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
};
