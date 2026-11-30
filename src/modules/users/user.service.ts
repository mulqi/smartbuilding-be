import { Role, type Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";
import { prisma } from "../../config/prisma";
import { AppError } from "../../middlewares/errorHandler";

const publicUserSelect = {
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

export async function listUsers() {
  return prisma.user.findMany({
    orderBy: [{ name: "asc" }, { email: "asc" }],
    select: publicUserSelect,
  });
}

export async function createUser(input: {
  name: string;
  email: string;
  password: string;
  role: Role;
  buildingId?: string | null | undefined;
}) {
  await assertBuildingExists(input.buildingId);
  const passwordHash = await bcrypt.hash(input.password, 12);
  return prisma.user.create({
    data: {
      name: input.name,
      email: input.email,
      passwordHash,
      role: input.role,
      ...(input.buildingId === undefined ? {} : { buildingId: input.buildingId }),
    },
    select: publicUserSelect,
  });
}

export async function updateOwnProfile(
  userId: string,
  input: { name?: string | undefined; email?: string | undefined },
) {
  return prisma.user.update({
    where: { id: userId },
    data: {
      ...(input.name === undefined ? {} : { name: input.name }),
      ...(input.email === undefined ? {} : { email: input.email }),
    },
    select: publicUserSelect,
  });
}

export async function changeOwnPassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { passwordHash: true },
  });
  if (!user) throw new AppError("User not found", 404, "USER_NOT_FOUND");

  if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
    throw new AppError("Current password is incorrect", 400, "INVALID_CURRENT_PASSWORD");
  }

  const passwordHash = await bcrypt.hash(newPassword, 12);
  await prisma.user.update({ where: { id: userId }, data: { passwordHash } });
}

export async function updateUser(
  id: string,
  input: {
    name?: string | undefined;
    email?: string | undefined;
    role?: Role | undefined;
    isActive?: boolean | undefined;
    buildingId?: string | null | undefined;
  },
) {
  if (input.buildingId !== undefined) await assertBuildingExists(input.buildingId);
  return prisma.user.update({
    where: { id },
    data: {
      ...(input.name === undefined ? {} : { name: input.name }),
      ...(input.email === undefined ? {} : { email: input.email }),
      ...(input.role === undefined ? {} : { role: input.role }),
      ...(input.isActive === undefined ? {} : { isActive: input.isActive }),
      ...(input.buildingId === undefined ? {} : { buildingId: input.buildingId }),
    },
    select: publicUserSelect,
  });
}

export async function deleteUser(id: string, actorId: string): Promise<void> {
  if (id === actorId) {
    throw new AppError("You cannot delete your own account", 400, "CANNOT_DELETE_SELF");
  }
  await prisma.user.delete({ where: { id } });
}

async function assertBuildingExists(buildingId: string | null | undefined): Promise<void> {
  if (buildingId === null || buildingId === undefined) return;
  const building = await prisma.building.findUnique({ where: { id: buildingId }, select: { id: true } });
  if (!building) throw new AppError("Building not found", 404, "BUILDING_NOT_FOUND");
}
