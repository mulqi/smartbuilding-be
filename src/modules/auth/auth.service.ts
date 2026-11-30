import { randomBytes } from "node:crypto";
import { AuthAuditAction, Role, type Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { env } from "../../config/env";
import { prisma } from "../../config/prisma";
import { AppError } from "../../middlewares/errorHandler";

export interface AuthenticatedUser {
  id: string;
  email: string;
  role: Role;
  buildingId: string | null;
}

const userProfileSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  isActive: true,
  buildingId: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
  building: {
    select: { id: true, code: true, name: true },
  },
} satisfies Prisma.UserSelect;

let timingHash: Promise<string> | undefined;

export async function authenticateCredentials(
  email: string,
  password: string,
): Promise<{ token: string; user: Prisma.UserGetPayload<{ select: typeof userProfileSelect }> }> {
  const user = await prisma.user.findUnique({ where: { email } });
  const passwordHash = user?.passwordHash ?? (await getTimingHash());
  const passwordMatches = await bcrypt.compare(password, passwordHash);

  if (!user || !user.isActive || !passwordMatches) {
    throw new AppError("Invalid email or password", 401, "UNAUTHORIZED");
  }

  const updatedUser = await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
    select: userProfileSelect,
  });

  return { token: createAccessToken(user.id), user: updatedUser };
}

export async function getActivePrincipal(userId: string): Promise<AuthenticatedUser | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, role: true, buildingId: true, isActive: true },
  });
  if (!user || !user.isActive) return null;

  return {
    id: user.id,
    email: user.email,
    role: user.role,
    buildingId: user.buildingId,
  };
}

export async function getUserProfile(
  userId: string,
): Promise<Prisma.UserGetPayload<{ select: typeof userProfileSelect }>> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: userProfileSelect,
  });
  if (!user || !user.isActive) {
    throw new AppError("User account is unavailable", 401, "UNAUTHORIZED");
  }
  return user;
}

export async function recordLogout(input: {
  user: AuthenticatedUser;
  ipAddress?: string;
  userAgent?: string;
}): Promise<void> {
  await prisma.authAuditLog.create({
    data: {
      userId: input.user.id,
      actorEmail: input.user.email,
      action: AuthAuditAction.LOGOUT,
      ...(input.ipAddress === undefined ? {} : { ipAddress: input.ipAddress.slice(0, 45) }),
      ...(input.userAgent === undefined ? {} : { userAgent: input.userAgent.slice(0, 255) }),
    },
  });
}

export function verifyAccessToken(token: string): string | null {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET, {
      algorithms: ["HS256"],
      issuer: "smartbuilding-be",
      audience: "smartbuilding-api",
    });
    if (typeof payload === "string" || typeof payload.sub !== "string") return null;
    return payload.sub;
  } catch (error: unknown) {
    if (error instanceof jwt.JsonWebTokenError) return null;
    throw error;
  }
}

function createAccessToken(userId: string): string {
  const match = /^([1-9]\d{0,5})([smhd])$/.exec(env.JWT_EXPIRES_IN);
  const amount = Number(match?.[1]);
  const unit = match?.[2];
  const secondsPerUnit: Record<string, number> = {
    s: 1,
    m: 60,
    h: 60 * 60,
    d: 24 * 60 * 60,
  };
  const multiplier = unit ? secondsPerUnit[unit] : undefined;
  if (!Number.isSafeInteger(amount) || multiplier === undefined) {
    throw new Error("JWT_EXPIRES_IN is invalid");
  }

  return jwt.sign({}, env.JWT_SECRET, {
    algorithm: "HS256",
    audience: "smartbuilding-api",
    expiresIn: amount * multiplier,
    issuer: "smartbuilding-be",
    subject: userId,
  });
}

async function getTimingHash(): Promise<string> {
  timingHash ??= bcrypt.hash(randomBytes(32).toString("hex"), 12);
  return timingHash;
}
