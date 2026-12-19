-- CreateEnum
CREATE TYPE "CommandStatus" AS ENUM ('idle', 'pending', 'acked', 'failed', 'timeout');

-- CreateEnum
CREATE TYPE "ReportSource" AS ENUM ('mqtt', 'rest', 'polling', 'unknown');

-- CreateEnum
CREATE TYPE "WattSource" AS ENUM ('learned', 'rated', 'measured', 'none');

-- AlterTable
ALTER TABLE "ControllerNode" ALTER COLUMN "totalPorts" SET DEFAULT 16;

-- AlterTable
ALTER TABLE "Device" ADD COLUMN     "commandSource" "TriggerSource",
ADD COLUMN     "commandStatus" "CommandStatus" NOT NULL DEFAULT 'idle',
ADD COLUMN     "correlationId" TEXT,
ADD COLUMN     "errorMessage" TEXT,
ADD COLUMN     "lastCommandAt" TIMESTAMP(3),
ADD COLUMN     "lastReportedAt" TIMESTAMP(3),
ADD COLUMN     "learnedWatt" DOUBLE PRECISION,
ADD COLUMN     "reportSource" "ReportSource" NOT NULL DEFAULT 'unknown',
ADD COLUMN     "reportedState" BOOLEAN,
ADD COLUMN     "wattAt" TIMESTAMP(3),
ADD COLUMN     "wattSource" "WattSource" NOT NULL DEFAULT 'none',
ALTER COLUMN "currentWatt" DROP NOT NULL,
ALTER COLUMN "currentWatt" DROP DEFAULT;

-- CreateTable
CREATE TABLE "PowerMeter" (
    "nodeId" TEXT NOT NULL,
    "sampledAt" TIMESTAMP(3) NOT NULL,
    "watts" DOUBLE PRECISION,
    "voltage" DOUBLE PRECISION,
    "current" DOUBLE PRECISION,
    "frequency" DOUBLE PRECISION,
    "powerFactor" DOUBLE PRECISION,
    "overPowerAlarm" BOOLEAN,
    "energyWh" DOUBLE PRECISION,
    "energyAt" TIMESTAMP(3),
    "baselineW" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "stale" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "PowerMeter_pkey" PRIMARY KEY ("nodeId")
);

-- CreateTable
CREATE TABLE "MeterReading" (
    "nodeId" TEXT NOT NULL,
    "slot" TIMESTAMP(3) NOT NULL,
    "sampledAt" TIMESTAMP(3) NOT NULL,
    "watts" DOUBLE PRECISION,
    "voltage" DOUBLE PRECISION,
    "current" DOUBLE PRECISION,
    "frequency" DOUBLE PRECISION,
    "powerFactor" DOUBLE PRECISION,
    "overPowerAlarm" BOOLEAN,
    "stale" BOOLEAN NOT NULL,

    CONSTRAINT "MeterReading_pkey" PRIMARY KEY ("nodeId","slot")
);

-- CreateTable
CREATE TABLE "MeterEnergyBucket" (
    "nodeId" TEXT NOT NULL,
    "recordedHour" TIMESTAMP(3) NOT NULL,
    "energyWh" DOUBLE PRECISION,
    "wattSeconds" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "ampSeconds" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "powerSec" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "currentSec" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "energySec" DOUBLE PRECISION NOT NULL DEFAULT 0,

    CONSTRAINT "MeterEnergyBucket_pkey" PRIMARY KEY ("nodeId","recordedHour")
);

-- CreateIndex
CREATE INDEX "MeterReading_slot_idx" ON "MeterReading"("slot");

-- CreateIndex
CREATE UNIQUE INDEX "Device_correlationId_key" ON "Device"("correlationId");

-- CreateIndex
CREATE INDEX "Device_commandStatus_lastCommandAt_idx" ON "Device"("commandStatus", "lastCommandAt");

-- AddForeignKey
ALTER TABLE "PowerMeter" ADD CONSTRAINT "PowerMeter_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "ControllerNode"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MeterReading" ADD CONSTRAINT "MeterReading_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "PowerMeter"("nodeId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MeterEnergyBucket" ADD CONSTRAINT "MeterEnergyBucket_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "PowerMeter"("nodeId") ON DELETE CASCADE ON UPDATE CASCADE;

