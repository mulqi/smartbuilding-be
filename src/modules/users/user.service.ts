import { Role, type Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";
import { prisma } from "../../config/prisma";
import { getBuildingScope } from "../../middlewares/auth";
import { AppError } from "../../middlewares/errorHandler";
import { disconnectUserSockets } from "../../realtime/socket";
import type { AuthenticatedUser } from "../auth/auth.service";

const publicUserSelect = {
  id: true,
  name: true,
  username: true,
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

export async function listUsers(actor: AuthenticatedUser) {
  return prisma.user.findMany({
    where: getBuildingScope(actor),
    orderBy: [{ name: "asc" }, { username: "asc" }],
    select: publicUserSelect,
  });
}

export async function createUser(input: {
  name: string;
  username: string;
  password: string;
  role: Role;
  buildingId?: string | null | undefined;
}, actor: AuthenticatedUser) {
  const scope = getBuildingScope(actor);
  let buildingId = input.buildingId ?? null;

  if (actor.role === Role.BUILDING_ADMIN) {
    if (input.role !== Role.OPERATOR) {
      throw new AppError("Building administrators can only create operators", 403, "FORBIDDEN");
    }
    if (input.buildingId !== undefined && input.buildingId !== scope.buildingId) {
      throw new AppError("Users can only be created in the assigned building", 403, "FORBIDDEN");
    }
    buildingId = scope.buildingId ?? null;
  } else if (input.role === Role.SUPER_ADMIN) {
    if (buildingId !== null) {
      throw new AppError("Super administrators cannot be assigned to a building", 400, "INVALID_BUILDING_ROLE");
    }
  } else if (!buildingId) {
    throw new AppError("A building is required for this user role", 400, "BUILDING_REQUIRED");
  }

  await assertBuildingExists(buildingId);
  const passwordHash = await bcrypt.hash(input.password, 12);
  return prisma.user.create({
    data: {
      name: input.name,
      username: input.username,
      passwordHash,
      role: input.role,
      buildingId,
    },
    select: publicUserSelect,
  });
}

export async function updateOwnProfile(
  userId: string,
  input: { name?: string | undefined; username?: string | undefined },
) {
  return prisma.user.update({
    where: { id: userId },
    data: {
      ...(input.name === undefined ? {} : { name: input.name }),
      ...(input.username === undefined ? {} : { username: input.username }),
    },
    select: publicUserSelect,
  });
}

export async function changeOwnPassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
  confirmPassword: string,
): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { passwordHash: true },
  });
  if (!user) throw new AppError("User not found", 404, "USER_NOT_FOUND");

  if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
    throw new AppError("Current password is incorrect", 400, "INVALID_CURRENT_PASSWORD");
  }
  if (newPassword !== confirmPassword) {
    throw new AppError("New password and confirmation do not match", 400, "PASSWORD_CONFIRMATION_MISMATCH");
  }

  const passwordHash = await bcrypt.hash(newPassword, 12);
  await prisma.user.update({ where: { id: userId }, data: { passwordHash } });
}

export async function verifyOwnPassword(userId: string, currentPassword: string): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { passwordHash: true },
  });
  if (!user) throw new AppError("User account is unavailable", 401, "UNAUTHORIZED");

  return bcrypt.compare(currentPassword, user.passwordHash);
}

export async function setOwnRecoveryPin(
  userId: string,
  currentPassword: string,
  recoveryPin: string,
): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { passwordHash: true },
  });
  if (!user) throw new AppError("User not found", 404, "USER_NOT_FOUND");
  if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
    throw new AppError("Current password is incorrect", 400, "INVALID_CURRENT_PASSWORD");
  }

  const recoveryPinHash = await bcrypt.hash(recoveryPin, 12);
  await prisma.user.update({ where: { id: userId }, data: { recoveryPinHash } });
}

export async function updateUser(
  id: string,
  input: {
    name?: string | undefined;
    username?: string | undefined;
    password?: string | undefined;
    role?: Role | undefined;
    isActive?: boolean | undefined;
    buildingId?: string | null | undefined;
  },
  actor: AuthenticatedUser,
) {
  const scope = getBuildingScope(actor);
  const existing = await prisma.user.findFirst({
    where: { id, ...scope },
    select: { id: true, role: true, buildingId: true },
  });
  if (!existing) throw new AppError("User not found", 404, "USER_NOT_FOUND");

  if (actor.role === Role.BUILDING_ADMIN) {
    if (existing.role !== Role.OPERATOR || (input.role !== undefined && input.role !== Role.OPERATOR)) {
      throw new AppError("Building administrators can only manage operators", 403, "FORBIDDEN");
    }
    if (input.buildingId !== undefined && input.buildingId !== scope.buildingId) {
      throw new AppError("Users can only be assigned to the administrator's building", 403, "FORBIDDEN");
    }
  } else {
    const nextRole = input.role ?? existing.role;
    const nextBuildingId =
      input.role === Role.SUPER_ADMIN && input.buildingId === undefined
        ? null
        : input.buildingId === undefined
          ? existing.buildingId
          : input.buildingId;
    if (nextRole === Role.SUPER_ADMIN && nextBuildingId !== null) {
      throw new AppError("Super administrators cannot be assigned to a building", 400, "INVALID_BUILDING_ROLE");
    }
    if (nextRole !== Role.SUPER_ADMIN && !nextBuildingId) {
      throw new AppError("A building is required for this user role", 400, "BUILDING_REQUIRED");
    }
  }

  if (input.buildingId !== undefined) await assertBuildingExists(input.buildingId);
  const passwordHash =
    input.password === undefined || input.password === ""
      ? undefined
      : await bcrypt.hash(input.password, 12);
  const buildingId =
    actor.role === Role.SUPER_ADMIN && input.role === Role.SUPER_ADMIN
      ? null
      : input.buildingId;
  const updatedUser = await prisma.user.update({
    where: { id },
    data: {
      ...(input.name === undefined ? {} : { name: input.name }),
      ...(input.username === undefined ? {} : { username: input.username }),
      ...(passwordHash === undefined ? {} : { passwordHash }),
      ...(input.role === undefined ? {} : { role: input.role }),
      ...(input.isActive === undefined ? {} : { isActive: input.isActive }),
      ...(buildingId === undefined ? {} : { buildingId }),
    },
    select: publicUserSelect,
  });
  disconnectUserSockets(id);
  return updatedUser;
}

export async function deleteUser(id: string, actor: AuthenticatedUser): Promise<void> {
  if (id === actor.id) {
    throw new AppError("You cannot delete your own account", 400, "CANNOT_DELETE_SELF");
  }
  const scope = getBuildingScope(actor);
  const target = await prisma.user.findFirst({
    where: { id, ...scope },
    select: { id: true, role: true },
  });
  if (!target) throw new AppError("User not found", 404, "USER_NOT_FOUND");
  if (actor.role === Role.BUILDING_ADMIN && target.role !== Role.OPERATOR) {
    throw new AppError("Building administrators can only manage operators", 403, "FORBIDDEN");
  }
  await prisma.user.delete({ where: { id: target.id } });
  disconnectUserSockets(target.id);
}

async function assertBuildingExists(buildingId: string | null | undefined): Promise<void> {
  if (buildingId === null || buildingId === undefined) return;
  const building = await prisma.building.findUnique({ where: { id: buildingId }, select: { id: true } });
  if (!building) throw new AppError("Building not found", 404, "BUILDING_NOT_FOUND");
}
