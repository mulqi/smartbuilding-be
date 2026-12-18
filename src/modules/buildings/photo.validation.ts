import sharp from "sharp";
import { z } from "zod";
import { AppError } from "../../middlewares/errorHandler";

const prefix = "data:image/webp;base64,";
const maxBytes = 1024 * 1024;
export const photoChanges = z.array(z.strictObject({
  floor: z.string().max(100),
  filename: z.string().regex(/^[^/\\\x00-\x1f]{1,250}\.webp$/i).optional(),
  data: z.string().max(1_400_000).startsWith(prefix).nullable(),
})).min(1).refine(
  (items) => new Set(items.map(({ floor }) => floor)).size === items.length,
  "Duplicate photo target",
);

export async function validateWebp(bytes: Buffer) {
  if (bytes.length > maxBytes) throw new AppError("Photo exceeds 1 MiB", 413, "PHOTO_TOO_LARGE");
  try {
    if (bytes.length < 20 || bytes.readUInt32LE(4) !== bytes.length - 8) throw new Error();
    const image = sharp(bytes, { limitInputPixels: 16_000_000, failOn: "warning" });
    const meta = await image.metadata();
    if (meta.format !== "webp" || (meta.pages ?? 1) > 1) throw new Error();
    await image.raw().toBuffer();
  } catch {
    throw new AppError("Invalid static WebP", 400, "INVALID_PHOTO");
  }
}

export async function decodePhoto(data: string) {
  const bytes = Buffer.from(data.slice(prefix.length), "base64");
  if (prefix + bytes.toString("base64") !== data) {
    throw new AppError("Invalid WebP data URL", 400, "INVALID_PHOTO");
  }
  await validateWebp(bytes);
  return bytes;
}
