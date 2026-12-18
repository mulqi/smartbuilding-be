import { prisma } from "../src/config/prisma";
import { validateWebp } from "../src/modules/buildings/photo.validation";
import { photoStorage } from "../src/storage/photos";

type LegacyPhoto = {
  buildingId: string;
  floor: string;
  image: Uint8Array;
  path: string | null;
};

async function exportPhotos() {
  const staged: string[] = [];
  try {
    await prisma.$transaction(async (tx) => {
      const [legacy] = await tx.$queryRaw<{ present: boolean }[]>`
        SELECT EXISTS (SELECT FROM information_schema.columns
          WHERE table_schema = current_schema() AND table_name = 'BuildingPhoto'
            AND column_name = 'image') AS present
      `;
      if (!legacy?.present) return;
      await tx.$executeRaw`ALTER TABLE "BuildingPhoto"
        ADD COLUMN IF NOT EXISTS "path" VARCHAR(41),
        ADD COLUMN IF NOT EXISTS "exportHash" BYTEA`;
      const rows = await tx.buildingPhoto.findMany({ select: { buildingId: true, floor: true } });
      for (const { buildingId, floor } of rows) {
        const [row] = await tx.$queryRaw<LegacyPhoto[]>`
          SELECT * FROM "BuildingPhoto" WHERE "buildingId" = ${buildingId} AND "floor" = ${floor}
        `;
        if (!row) throw new Error("Missing legacy photo");
        const bytes = Buffer.from(row.image);
        if (row.path && (await photoStorage.read(row.path))?.equals(bytes)) continue;
        await validateWebp(bytes);
        const path = await photoStorage.put(bytes);
        staged.push(path);
        if (!(await photoStorage.read(path))?.equals(bytes)) throw new Error("Export verification failed");
        await tx.$executeRaw`UPDATE "BuildingPhoto" SET "path" = ${path}, "exportHash" = sha256("image")
          WHERE "buildingId" = ${buildingId} AND "floor" = ${floor}`;
      }
    }, { timeout: 600_000 });
  } catch (error) {
    await Promise.allSettled(staged.map((key) => photoStorage.remove(key)));
    throw error;
  }
  console.log("Photos exported:", staged.length);
}

exportPhotos().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
