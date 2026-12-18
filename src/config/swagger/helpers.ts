type JsonValue = string | number | boolean | null | JsonObject | JsonValue[];

export interface JsonObject {
  [key: string]: JsonValue;
}

export const schemaRef = (name: string): JsonObject => ({
  $ref: `#/components/schemas/${name}`,
});

export function successResponse(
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

export function errorResponse(description: string): JsonObject {
  return {
    description,
    content: {
      "application/json": {
        schema: schemaRef("ErrorResponse"),
      },
    },
  };
}

export function pathParameter(name: string, description: string): JsonObject {
  return {
    name,
    in: "path",
    required: true,
    description,
    schema: { type: "string", minLength: 1 },
  };
}

export function queryParameter(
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

export function jsonRequestBody(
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

export function operation(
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

export const genericFailureResponses = {
  "429": errorResponse("Request rate limit exceeded"),
  "500": errorResponse("Unexpected server error"),
};

export const successOrFailure = (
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
