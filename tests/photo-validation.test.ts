import assert from "node:assert/strict";
import test from "node:test";
import { decodePhoto, photoChanges } from "../src/modules/buildings/photo.validation";

test("WebP upload rejects malformed content, MIME, extension and oversized data", async () => {
  const data = "data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA";
  const photo = { floor: "", data, filename: "photo.webp" };
  assert.ok(photoChanges.safeParse([photo]).success);
  assert.ok(!photoChanges.safeParse([{ ...photo, filename: "photo.webp.exe" }]).success);
  assert.ok(!photoChanges.safeParse([{ ...photo, data: data.replace("webp", "png") }]).success);
  assert.ok(!photoChanges.safeParse([photo, photo]).success);
  await assert.rejects(decodePhoto(data + "!"), { code: "INVALID_PHOTO" });
  await assert.rejects(decodePhoto(data.slice(0, -28) + "A".repeat(28)), { code: "INVALID_PHOTO" });
  await assert.rejects(decodePhoto("data:image/webp;base64," + Buffer.alloc(1048577).toString("base64")), { statusCode: 413 });
});
