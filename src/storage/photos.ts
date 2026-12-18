import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { env } from "../config/env";

export const photoKey = z.string().regex(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.webp$/);

export interface PhotoStorage {
  put(bytes: Buffer): Promise<string>;
  read(key: string): Promise<Buffer | null>;
  remove(key: string): Promise<void>;
}

function file(key: string) {
  return join(env.PHOTO_STORAGE_DIR, photoKey.parse(key));
}

function missing(error: unknown) {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

export const photoStorage: PhotoStorage = {
  async put(bytes) {
    await mkdir(env.PHOTO_STORAGE_DIR, { recursive: true, mode: 0o700 });
    const key = randomUUID() + ".webp";
    try {
      await writeFile(file(key), bytes, { flag: "wx", mode: 0o600, flush: true });
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) {
        await this.remove(key);
      }
      throw error;
    }
    return key;
  },
  async read(key) {
    try {
      return await readFile(file(key), { flag: constants.O_RDONLY | constants.O_NOFOLLOW });
    } catch (error) {
      if (missing(error)) return null;
      throw error;
    }
  },
  async remove(key) {
    try {
      await unlink(file(key));
    } catch (error) {
      if (!missing(error)) throw error;
    }
  },
};
