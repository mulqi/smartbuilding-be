import type { Prisma } from "@prisma/client";
import { AppError } from "../../middlewares/errorHandler";
import { resolveFloor } from "../../utils/resolveFloor";

async function assertFloorsUnused(
  tx: Prisma.TransactionClient,
  where: { buildingId: string; floor: { in: string[] } },
) {
  const devices = await tx.device.count({ where });
  const nodes = await tx.controllerNode.count({ where });
  if (!devices && !nodes) return;

  // Schedules always belong to a device. Disabled schedules do not clear a device conflict.
  const activeSchedules = await tx.schedule.count({ where: { device: where, isEnabled: true } });
  throw new AppError(
    "Cannot remove floors with devices, controller nodes or active schedules. Move or remove these resources first.",
    409,
    "FLOOR_IN_USE",
    { floors: where.floor.in, devices, nodes, activeSchedules },
  );
}

export async function syncFloors(
  tx: Prisma.TransactionClient,
  id: string,
  previous: string[],
  floors: string[],
  removed: string[],
  retired: string[],
  moveToFloor?: string,
) {
  const retained = previous.filter((name) => !removed.includes(name));
  if (retained.length + removed.length !== previous.length || floors.length < retained.length) {
    throw new AppError("Invalid floor selection", 400, "INVALID_FLOOR");
  }
  if (removed.some((name) => floors.includes(name))) {
    throw new AppError("Removed floors cannot remain in floors", 400, "INVALID_FLOOR");
  }
  const where = { buildingId: id, floor: { in: removed } };
  if (removed.length) {
    if (moveToFloor !== undefined) {
      if (!floors.includes(moveToFloor)) {
        throw new AppError("Destination must be a final floor", 400, "INVALID_FLOOR");
      }
    } else {
      await assertFloorsUnused(tx, where);
    }

    // Exclude covers and retained labels, including those about to be renamed.
    const stale = { buildingId: id, floor: { notIn: ["", ...retained] } };
    const photos = await tx.buildingPhoto.findMany({ where: stale, select: { path: true } });
    await tx.buildingPhoto.deleteMany({ where: stale });
    retired.push(...photos.map(({ path }) => path));
  }
  await renameFloors(tx, id, retained, floors);
  // Move after renames so a destination that was renamed is not moved twice.
  if (moveToFloor !== undefined) {
    const data = resolveFloor(moveToFloor);
    await tx.controllerNode.updateMany({ where, data });
    await tx.device.updateMany({ where, data });
  }
}

async function renameFloors(
  tx: Prisma.TransactionClient,
  id: string,
  retained: string[],
  floors: string[],
) {
  const changes = retained.flatMap((name, i) =>
    name === floors[i] ? [] : ([[name, floors[i]!]] as const),
  );
  if (!changes.length) return;
  const targets = new Map(changes);
  const where = { buildingId: id, floor: { in: [...targets.keys()] } };
  const photos = await tx.buildingPhoto.findMany({ where });
  if (photos.length) {
    await tx.buildingPhoto.deleteMany({ where });
    await tx.buildingPhoto.createMany({
      data: photos.map((photo) => ({ ...photo, floor: targets.get(photo.floor)! })),
    });
  }
  // One update per table handles simultaneous swaps without renaming a row twice.
  const mapping = JSON.stringify(Object.fromEntries(changes));
  await tx.$executeRaw`
    UPDATE "ControllerNode" SET "floor" = labels.value, "updatedAt" = NOW()
    FROM jsonb_each_text(${mapping}::jsonb) AS labels
    WHERE "buildingId" = ${id} AND "floor" = labels.key
  `;
  await tx.$executeRaw`
    UPDATE "Device" SET "floor" = labels.value, "updatedAt" = NOW()
    FROM jsonb_each_text(${mapping}::jsonb) AS labels
    WHERE "buildingId" = ${id} AND "floor" = labels.key
  `;
}
