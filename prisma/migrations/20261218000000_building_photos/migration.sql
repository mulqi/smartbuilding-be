CREATE TABLE "BuildingPhoto" (
  "buildingId" TEXT NOT NULL,
  "floor" VARCHAR(100) NOT NULL,
  "image" BYTEA NOT NULL,
  CONSTRAINT "BuildingPhoto_pkey" PRIMARY KEY ("buildingId", "floor"),
  CONSTRAINT "BuildingPhoto_buildingId_fkey" FOREIGN KEY ("buildingId")
    REFERENCES "Building"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
