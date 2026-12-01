import type { Request, RequestHandler } from "express";
import { Role } from "@prisma/client";
import { AppError } from "./errorHandler";
import {
  getActivePrincipal,
  verifyAccessToken,
  type AuthenticatedUser,
} from "../modules/auth/auth.service";

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

export const authenticate: RequestHandler = async (request, _response, next) => {
  const token = readBearerToken(request);
  if (!token) {
    next(new AppError("Authentication required", 401, "UNAUTHORIZED"));
    return;
  }

  const userId = verifyAccessToken(token);
  if (!userId) {
    next(new AppError("Invalid or expired access token", 401, "UNAUTHORIZED"));
    return;
  }

  const user = await getActivePrincipal(userId);
  if (!user) {
    next(new AppError("Invalid or expired access token", 401, "UNAUTHORIZED"));
    return;
  }

  request.user = user;
  next();
};

export function requireRole(...roles: Role[]): RequestHandler {
  return (request, _response, next) => {
    if (!request.user) {
      next(new AppError("Authentication required", 401, "UNAUTHORIZED"));
      return;
    }
    if (!roles.includes(request.user.role)) {
      next(new AppError("You do not have permission to perform this action", 403, "FORBIDDEN"));
      return;
    }
    next();
  };
}

export function getAuthenticatedUser(request: Request): AuthenticatedUser {
  if (!request.user) {
    throw new AppError("Authentication required", 401, "UNAUTHORIZED");
  }
  return request.user;
}

export function getBuildingScope(user: AuthenticatedUser): { buildingId?: string } {
  if (user.role === Role.SUPER_ADMIN) return {};
  if (!user.buildingId) {
    throw new AppError("User is not assigned to a building", 403, "BUILDING_ASSIGNMENT_REQUIRED");
  }
  return { buildingId: user.buildingId };
}

export function assertBuildingAccess(user: AuthenticatedUser, buildingId: string): void {
  const scope = getBuildingScope(user);
  if (scope.buildingId !== undefined && scope.buildingId !== buildingId) {
    throw new AppError("Resource not found", 404, "RESOURCE_NOT_FOUND");
  }
}

function readBearerToken(request: Request): string | null {
  const authorization = request.get("authorization");
  if (!authorization) return null;
  const [scheme, token, ...extra] = authorization.trim().split(/\s+/);
  if (scheme?.toLowerCase() !== "bearer" || !token || extra.length > 0) return null;
  return token;
}
