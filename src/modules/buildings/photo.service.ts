import type { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { assertBuildingAccess } from "../../middlewares/auth";
import { AppError } from "../../middlewares/errorHandler";
import { photoStorage } from "../../storage/photos";
import type { AuthenticatedUser } from "../auth/auth.service";
import { decodePhoto, type photoChanges } from "./photo.validation";

export async function listBuildingPhotos(id: string, user: AuthenticatedUser, cover = false) {
  assertBuildingAccess(user, id);
  const rows = await prisma.buildingPhoto.findMany({
    where: { buildingId: id, ...(cover ? { floor: "" } : {}) },
  });
  return Object.fromEntries(rows.map(({ floor, path }) => [
    floor, "/buildings/" + encodeURIComponent(id) + "/photos/" + path,
  ]));
}

export async function readPhoto(id: string, key: string, user: AuthenticatedUser) {
  assertBuildingAccess(user, id);
  const record = await prisma.buildingPhoto.findFirst({ where: { buildingId: id, path: key } });
  const bytes = record && await photoStorage.read(record.path);
  if (!bytes) throw new AppError("Photo not found", 404, "PHOTO_NOT_FOUND");
  return bytes;
}

async function cleanup(keys: string[]) {
  for (const key of keys) {
    try {
      await photoStorage.remove(key);
    } catch (error) {
      console.error("Photo cleanup failed", key, error);
    }
  }
}

type Changes = ReturnType<typeof photoChanges.parse>;
type SavePhotos = (buildingId: string, floors: string[]) => Promise<void>;

// Stage files before taking a building lock. Retire replaced keys only after commit.
export async function withPhotos<T>(
  changes: Changes | undefined,
  work: (tx: Prisma.TransactionClient, save: SavePhotos, retired: string[]) => Promise<T>,
): Promise<T> {
  const staged: string[] = [];
  const retired: string[] = [];
  const paths = new Map<string, string | null>();
  let result: T;
  try {
    for (const { floor, data } of changes ?? []) {
      const path = data === null ? null : await photoStorage.put(await decodePhoto(data));
      if (path) staged.push(path);
      paths.set(floor, path);
    }
    result = await prisma.$transaction(async (tx) => {
      const save: SavePhotos = async (buildingId, floors) => {
        for (const [floor, path] of paths) {
          if (floor && !floors.includes(floor)) {
            throw new AppError("Unknown floor", 400, "INVALID_FLOOR");
          }
          const where = { buildingId_floor: { buildingId, floor } };
          const old = await tx.buildingPhoto.findUnique({ where });
          if (old) retired.push(old.path);
          if (path) {
            await tx.buildingPhoto.upsert({
              where, create: { buildingId, floor, path }, update: { path },
            });
          } else if (old) {
            await tx.buildingPhoto.delete({ where });
          }
        }
      };
      return work(tx, save, retired);
    });
  } catch (error) {
    await cleanup(staged);
    throw error;
  }
  await cleanup(retired);
  return result;
}
