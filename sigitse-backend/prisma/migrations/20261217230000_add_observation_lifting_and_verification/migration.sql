-- AlterEnum
ALTER TYPE "RequestStatus" ADD VALUE 'LEVANTAMIENTO_PRESENTADO';
ALTER TYPE "RequestStatus" ADD VALUE 'EN_VERIFICACION';

-- AlterEnum
ALTER TYPE "DocumentType" ADD VALUE 'LEVANTAMIENTO_OBSERVACIONES';

-- CreateEnum
CREATE TYPE "ObservationLiftingStatus" AS ENUM (
  'PENDIENTE',
  'PRESENTADO',
  'EN_VERIFICACION',
  'RESUELTO_CONFORME',
  'RESUELTO_CON_OBSERVACIONES',
  'VENCIDO_CERRADO'
);

-- CreateEnum
CREATE TYPE "LiftingVerificationMode" AS ENUM ('DOCUMENTAL', 'PRESENCIAL');

-- CreateEnum
CREATE TYPE "LiftingItemOutcome" AS ENUM ('PENDIENTE', 'CUMPLE', 'NO_CUMPLE');

-- AlterTable
ALTER TABLE "Document" ADD COLUMN "observationLiftingId" INTEGER;

-- CreateTable
CREATE TABLE "ObservationLifting" (
    "id" SERIAL NOT NULL,
    "itseRequestId" INTEGER NOT NULL,
    "status" "ObservationLiftingStatus" NOT NULL DEFAULT 'PENDIENTE',
    "grantedBusinessDays" INTEGER NOT NULL DEFAULT 3,
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dueAt" DATE NOT NULL,
    "createdById" INTEGER,
    "originVisitId" INTEGER,
    "responseNote" TEXT,
    "respondedAt" TIMESTAMP(3),
    "respondedById" INTEGER,
    "isLate" BOOLEAN NOT NULL DEFAULT false,
    "verificationMode" "LiftingVerificationMode",
    "verificationStartedAt" TIMESTAMP(3),
    "verificationStartedById" INTEGER,
    "verificationVisitId" INTEGER,
    "resolutionSummary" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "resolvedById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ObservationLifting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ObservationLiftingItem" (
    "id" SERIAL NOT NULL,
    "observationLiftingId" INTEGER NOT NULL,
    "itemCode" VARCHAR(16) NOT NULL,
    "itemLabel" TEXT NOT NULL,
    "originalDetail" TEXT NOT NULL,
    "applicantResponse" TEXT,
    "outcome" "LiftingItemOutcome" NOT NULL DEFAULT 'PENDIENTE',
    "verificationNote" TEXT,
    "verificationMode" "LiftingVerificationMode",
    "evidenceSummary" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "verifiedById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ObservationLiftingItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ObservationLifting_itseRequestId_key" ON "ObservationLifting"("itseRequestId");

-- CreateIndex
CREATE INDEX "ObservationLiftingItem_observationLiftingId_id_idx" ON "ObservationLiftingItem"("observationLiftingId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ObservationLiftingItem_observationLiftingId_itemCode_key" ON "ObservationLiftingItem"("observationLiftingId", "itemCode");

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_observationLiftingId_fkey" FOREIGN KEY ("observationLiftingId") REFERENCES "ObservationLifting"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ObservationLifting" ADD CONSTRAINT "ObservationLifting_itseRequestId_fkey" FOREIGN KEY ("itseRequestId") REFERENCES "ItseRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ObservationLifting" ADD CONSTRAINT "ObservationLifting_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ObservationLifting" ADD CONSTRAINT "ObservationLifting_respondedById_fkey" FOREIGN KEY ("respondedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ObservationLifting" ADD CONSTRAINT "ObservationLifting_verificationStartedById_fkey" FOREIGN KEY ("verificationStartedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ObservationLifting" ADD CONSTRAINT "ObservationLifting_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ObservationLiftingItem" ADD CONSTRAINT "ObservationLiftingItem_observationLiftingId_fkey" FOREIGN KEY ("observationLiftingId") REFERENCES "ObservationLifting"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ObservationLiftingItem" ADD CONSTRAINT "ObservationLiftingItem_verifiedById_fkey" FOREIGN KEY ("verifiedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
