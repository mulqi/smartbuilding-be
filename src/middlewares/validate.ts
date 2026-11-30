import type { RequestHandler, Response } from "express";
import type { ZodType } from "zod";
import { AppError } from "./errorHandler";

export type ValidationTarget = "body" | "params" | "query";
type ValidationSchemas = Partial<Record<ValidationTarget, ZodType>>;
type ValidatedValues = Partial<Record<ValidationTarget, unknown>>;

export const validateRequest = (schemas: ValidationSchemas): RequestHandler => {
  return (request, response, next) => {
    const validated: ValidatedValues = {};
    for (const target of ["params", "query", "body"] as const) {
      const schema = schemas[target];
      if (!schema) continue;

      const result = schema.safeParse(request[target]);
      if (!result.success) {
        next(new AppError("Request validation failed", 400, "VALIDATION_ERROR", result.error.issues));
        return;
      }
      validated[target] = result.data;
    }
    response.locals.validated = validated;
    next();
  };
};

export function getValidated<T>(response: Response, target: ValidationTarget): T {
  const validated = response.locals.validated as ValidatedValues | undefined;
  const value = validated?.[target];
  if (value === undefined) {
    throw new Error(`Validated request value is missing for ${target}`);
  }
  return value as T;
}
