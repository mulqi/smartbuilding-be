import { rateLimit } from "express-rate-limit";
import type { RequestHandler } from "express";

function createRateLimiter(windowMs: number, limit: number): RequestHandler {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_request, response) => {
      response.status(429).json({
        success: false,
        error: {
          code: "RATE_LIMIT_EXCEEDED",
          message: "Too many requests. Please try again later.",
        },
      });
    },
  });
}

export const authLimiter = createRateLimiter(15 * 60 * 1000, 10);
export const apiLimiter = createRateLimiter(15 * 60 * 1000, 300);
export const commandLimiter = createRateLimiter(60 * 1000, 60);
