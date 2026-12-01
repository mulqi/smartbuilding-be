import { rateLimit } from "express-rate-limit";
import type { RateLimitInfo } from "express-rate-limit";
import type { RequestHandler } from "express";

declare global {
  namespace Express {
    interface Request {
      rateLimit?: RateLimitInfo;
    }
  }
}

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

export const authLimiter = rateLimit({
  windowMs: 120000,
  max: 3,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (request, response) => {
    const resetTime = request.rateLimit?.resetTime;
    const retryAfterSeconds =
      resetTime === undefined
        ? 120
        : Math.max(0, Math.ceil((resetTime.getTime() - Date.now()) / 1000));

    response.setHeader("Retry-After", String(retryAfterSeconds));
    response.status(429).json({
      success: false,
      error: {
        code: "RATE_LIMIT_EXCEEDED",
        message: "Too many failed login attempts.",
        details: { retryAfterSeconds },
      },
    });
  },
});
export const apiLimiter = createRateLimiter(15 * 60 * 1000, 300);
export const commandLimiter = createRateLimiter(60 * 1000, 60);
