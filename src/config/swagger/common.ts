import {
  schemaRef,
  successResponse,
  operation,
  genericFailureResponses,
} from "./helpers";

export const paths = {
  "/health": {
    get: operation("Health", "Check API and dependency health", {
      "200": successResponse("Health information", schemaRef("HealthStatus")),
      ...genericFailureResponses,
    }, [], undefined, false),
  },
};

export const schemas = {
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
  DeletedResource: {
    type: "object",
    required: ["id"],
    properties: { id: { type: "string" } },
  },
};
