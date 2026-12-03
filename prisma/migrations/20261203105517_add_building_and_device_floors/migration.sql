-- AlterTable
ALTER TABLE "Building" ADD COLUMN     "floors" TEXT[] DEFAULT ARRAY['Floor 1', 'Floor 2', 'Floor 3']::TEXT[];

-- AlterTable
ALTER TABLE "Device" ADD COLUMN     "floor" VARCHAR(100) NOT NULL DEFAULT 'Floor 1';

UPDATE "Device"
SET "floor" = 'Floor ' || "floorNumber"::TEXT;

ALTER TABLE "Building"
ALTER COLUMN "floors" SET NOT NULL;
