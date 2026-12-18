import { Prisma } from "@prisma/client";
import type { ErrorRequestHandler, RequestHandler } from "express";
import { z } from "zod";

export class AppError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
    readonly code: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const notFoundHandler: RequestHandler = (request, _response, next) => {
  next(new AppError(`Route not found: ${request.method} ${request.path}`, 404, "NOT_FOUND"));
};

export const errorHandler: ErrorRequestHandler = (error: unknown, _request, response, _next) => {
  if (response.headersSent) return;

  if (error instanceof AppError) {
    writeError(response, error.statusCode, error.code, error.message, error.details);
    return;
  }
  if (error instanceof z.ZodError) {
    writeError(response, 400, "VALIDATION_ERROR", "Request validation failed", error.issues);
    return;
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      writeError(response, 409, "CONFLICT", "A record with the supplied unique value already exists");
      return;
    }
    if (error.code === "P2025") {
      writeError(response, 404, "NOT_FOUND", "The requested record does not exist");
      return;
    }
    if (error.code === "P2003") {
      writeError(response, 400, "RELATION_CONSTRAINT", "The request references a missing record");
      return;
    }
  }

  if (error instanceof Error && "type" in error && error.type === "entity.too.large") {
    writeError(response, 413, "PAYLOAD_TOO_LARGE", "Request body too large");
    return;
  }
  if (isJsonSyntaxError(error)) {
    writeError(response, 400, "INVALID_JSON", "Request body contains invalid JSON");
    return;
  }
  console.error("Unhandled request error", error);
  writeError(response, 500, "INTERNAL_SERVER_ERROR", "An unexpected server error occurred");
};

function isJsonSyntaxError(error: unknown): boolean {
  return (
    error instanceof SyntaxError &&
    "status" in error &&
    error.status === 400 &&
    "body" in error
  );
}

function writeError(
  response: Parameters<ErrorRequestHandler>[2],
  statusCode: number,
  code: string,
  message: string,
  details?: unknown,
): void {
  const error = details === undefined ? { code, message } : { code, message, details };
  response.status(statusCode).json({ success: false, error });
}
