import { readdir } from "node:fs/promises";
import { env } from "../src/config/env";
import { prisma } from "../src/config/prisma";
import { photoKey, photoStorage } from "../src/storage/photos";

// Run offline against a dedicated volume. A live upload can still be awaiting commit.
async function prunePhotos() {
  const apply = process.argv.includes("--apply");
  const files = await readdir(env.PHOTO_STORAGE_DIR, { withFileTypes: true });
  const rows = await prisma.buildingPhoto.findMany({ select: { path: true } });
  const referenced = new Set(rows.map(({ path }) => path));
  for (const file of files) {
    if (!file.isFile() || !photoKey.safeParse(file.name).success || referenced.has(file.name)) continue;
    if (apply) await photoStorage.remove(file.name);
    console.log(apply ? "Removed" : "Unreferenced", file.name);
  }
}

prunePhotos().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
