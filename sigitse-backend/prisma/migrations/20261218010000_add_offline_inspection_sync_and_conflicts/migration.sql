-- CreateEnum
CREATE TYPE "InspectionSyncOperationType" AS ENUM ('SAVE_DRAFT', 'UPLOAD_PHOTO');

-- CreateEnum
CREATE TYPE "InspectionSyncStatus" AS ENUM ('APLICADO', 'CONFLICTO', 'DESCARTADO');

-- AlterTable
ALTER TABLE "ItseRequest"
  ADD COLUMN "inspectionRevision" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "InspectionPhoto"
  ADD COLUMN "clientOperationId" VARCHAR(64);

-- CreateTable
CREATE TABLE "InspectionSyncOperation" (
  "id" SERIAL NOT NULL,
  "clientOperationId" VARCHAR(64) NOT NULL,
  "itseRequestId" INTEGER NOT NULL,
  "visitId" INTEGER,
  "actorId" INTEGER NOT NULL,
  "operationType" "InspectionSyncOperationType" NOT NULL,
  "status" "InspectionSyncStatus" NOT NULL,
  "baseRevision" INTEGER,
  "clientRecordedAt" TIMESTAMP(3) NOT NULL,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "conflictReason" TEXT,
  "payload" JSONB,
  "quarantinedPhotoPath" TEXT,
  "resolvedAt" TIMESTAMP(3),
  "resolvedById" INTEGER,
  "resolutionNote" TEXT,

  CONSTRAINT "InspectionSyncOperation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "InspectionPhoto_clientOperationId_key" ON "InspectionPhoto"("clientOperationId");

-- CreateIndex
CREATE UNIQUE INDEX "InspectionSyncOperation_clientOperationId_key" ON "InspectionSyncOperation"("clientOperationId");

-- CreateIndex
CREATE INDEX "InspectionSyncOperation_itseRequestId_status_idx" ON "InspectionSyncOperation"("itseRequestId", "status");

-- CreateIndex
CREATE INDEX "InspectionSyncOperation_actorId_receivedAt_idx" ON "InspectionSyncOperation"("actorId", "receivedAt");

-- AddForeignKey
ALTER TABLE "InspectionSyncOperation"
  ADD CONSTRAINT "InspectionSyncOperation_itseRequestId_fkey"
  FOREIGN KEY ("itseRequestId") REFERENCES "ItseRequest"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InspectionSyncOperation"
  ADD CONSTRAINT "InspectionSyncOperation_actorId_fkey"
  FOREIGN KEY ("actorId") REFERENCES "User"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InspectionSyncOperation"
  ADD CONSTRAINT "InspectionSyncOperation_resolvedById_fkey"
  FOREIGN KEY ("resolvedById") REFERENCES "User"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
