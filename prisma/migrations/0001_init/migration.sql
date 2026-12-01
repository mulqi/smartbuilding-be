-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "DeviceCategory" AS ENUM ('LIGHTING', 'HVAC', 'POWER_OUTLET', 'SECURITY', 'OTHER');

-- CreateEnum
CREATE TYPE "DeviceState" AS ENUM ('ON', 'OFF');

-- CreateEnum
CREATE TYPE "TriggerSource" AS ENUM ('DASHBOARD', 'SCHEDULE', 'PHYSICAL_SWITCH', 'SYSTEM_FAILSAFE');

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('SUPER_ADMIN', 'BUILDING_ADMIN', 'OPERATOR');

-- CreateEnum
CREATE TYPE "AuthAuditAction" AS ENUM ('LOGOUT');

-- CreateTable
CREATE TABLE "Building" (
    "id" TEXT NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "address" VARCHAR(255),
    "timezone" VARCHAR(50) NOT NULL DEFAULT 'Asia/Jakarta',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Building_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "username" VARCHAR(32) NOT NULL,
    "passwordHash" VARCHAR(255) NOT NULL,
    "recoveryPinHash" VARCHAR(255),
    "role" "Role" NOT NULL DEFAULT 'OPERATOR',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "buildingId" TEXT,
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuthAuditLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "actorUsername" VARCHAR(32) NOT NULL,
    "action" "AuthAuditAction" NOT NULL,
    "ipAddress" VARCHAR(45),
    "userAgent" VARCHAR(255),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuthAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ControllerNode" (
    "id" TEXT NOT NULL,
    "buildingId" TEXT NOT NULL,
    "hardwareUid" VARCHAR(64) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "floorNumber" SMALLINT NOT NULL,
    "isOnline" BOOLEAN NOT NULL DEFAULT false,
    "ipAddress" VARCHAR(45),
    "wifiRssi" SMALLINT,
    "lastSeenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ControllerNode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Device" (
    "id" TEXT NOT NULL,
    "buildingId" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "channel" SMALLINT NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "roomZone" VARCHAR(80) NOT NULL,
    "floorNumber" SMALLINT NOT NULL,
    "category" "DeviceCategory" NOT NULL DEFAULT 'LIGHTING',
    "state" "DeviceState" NOT NULL DEFAULT 'OFF',
    "ratedWatt" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "currentWatt" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "lastToggledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Device_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Schedule" (
    "id" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "actionState" "DeviceState" NOT NULL,
    "timeOfDay" VARCHAR(5) NOT NULL,
    "daysOfWeek" SMALLINT[],
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "lastRunAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Schedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActivityLog" (
    "id" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "state" "DeviceState" NOT NULL,
    "source" "TriggerSource" NOT NULL DEFAULT 'DASHBOARD',
    "note" VARCHAR(160),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActivityLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HourlyEnergyLog" (
    "id" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "recordedHour" TIMESTAMP(3) NOT NULL,
    "sampleCount" INTEGER NOT NULL DEFAULT 1,
    "avgWatt" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "energyWh" DOUBLE PRECISION NOT NULL DEFAULT 0,

    CONSTRAINT "HourlyEnergyLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Building_code_key" ON "Building"("code");

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

-- CreateIndex
CREATE INDEX "User_buildingId_role_idx" ON "User"("buildingId", "role");

-- CreateIndex
CREATE INDEX "AuthAuditLog_userId_createdAt_idx" ON "AuthAuditLog"("userId", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "ControllerNode_hardwareUid_key" ON "ControllerNode"("hardwareUid");

-- CreateIndex
CREATE INDEX "ControllerNode_buildingId_floorNumber_idx" ON "ControllerNode"("buildingId", "floorNumber");

-- CreateIndex
CREATE INDEX "Device_buildingId_floorNumber_idx" ON "Device"("buildingId", "floorNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Device_nodeId_channel_key" ON "Device"("nodeId", "channel");

-- CreateIndex
CREATE INDEX "Schedule_isEnabled_timeOfDay_idx" ON "Schedule"("isEnabled", "timeOfDay");

-- CreateIndex
CREATE INDEX "ActivityLog_deviceId_createdAt_idx" ON "ActivityLog"("deviceId", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "HourlyEnergyLog_deviceId_recordedHour_key" ON "HourlyEnergyLog"("deviceId", "recordedHour");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "Building"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuthAuditLog" ADD CONSTRAINT "AuthAuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ControllerNode" ADD CONSTRAINT "ControllerNode_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "Building"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Device" ADD CONSTRAINT "Device_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "Building"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Device" ADD CONSTRAINT "Device_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "ControllerNode"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Schedule" ADD CONSTRAINT "Schedule_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "Device"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityLog" ADD CONSTRAINT "ActivityLog_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "Device"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HourlyEnergyLog" ADD CONSTRAINT "HourlyEnergyLog_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "Device"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "User"
ADD CONSTRAINT "User_username_format_check"
CHECK ("username" ~ '^[a-z0-9_]{1,32}$');

