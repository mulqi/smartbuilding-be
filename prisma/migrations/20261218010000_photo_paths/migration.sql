BEGIN;
ALTER TABLE "BuildingPhoto" ADD COLUMN IF NOT EXISTS "path" VARCHAR(41),
  ADD COLUMN IF NOT EXISTS "exportHash" BYTEA;
DO $$
BEGIN
  IF EXISTS (SELECT FROM "BuildingPhoto" WHERE "path" IS NULL
             OR "exportHash" IS DISTINCT FROM sha256("image")) THEN
    RAISE EXCEPTION 'Export existing photos with yarn photos:export before deploying this migration';
  END IF;
END $$;
ALTER TABLE "BuildingPhoto" ALTER COLUMN "path" SET NOT NULL,
  DROP COLUMN "image", DROP COLUMN "exportHash";
CREATE UNIQUE INDEX "BuildingPhoto_path_key" ON "BuildingPhoto"("path");
COMMIT;
