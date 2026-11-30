import type { Response } from "express";

export function sendSuccess<T>(
  response: Response,
  data: T,
  statusCode = 200,
  meta?: Record<string, unknown>,
): Response {
  const envelope = meta
    ? { success: true as const, data, meta }
    : { success: true as const, data };
  return response.status(statusCode).json(envelope);
}
