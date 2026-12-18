import {
  schemaRef,
  successResponse,
  errorResponse,
  jsonRequestBody,
  operation,
  genericFailureResponses,
} from "./helpers";

export const paths = {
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
};

export const schemas = {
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
  PasswordResetResult: {
    type: "object",
    required: ["passwordReset"],
    properties: { passwordReset: { type: "boolean", enum: [true] } },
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
};
