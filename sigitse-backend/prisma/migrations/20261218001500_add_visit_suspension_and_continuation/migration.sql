-- CreateEnum
CREATE TYPE "VisitSuspensionCause" AS ENUM (
  'AUSENCIA_ADMINISTRADO',
  'COMPLEJIDAD_ESTABLECIMIENTO',
  'IMPEDIMENTO_VERIFICACION',
  'CASO_FORTUITO_FUERZA_MAYOR'
);

-- AlterEnum
ALTER TYPE "ConclusionRoute" ADD VALUE 'CIERRE_ANTICIPADO_CAMPO';

-- AlterTable
ALTER TABLE "InspectionVisit"
  ADD COLUMN "suspensionCause" "VisitSuspensionCause",
  ADD COLUMN "suspensionDetail" TEXT,
  ADD COLUMN "suspensionActaNumber" VARCHAR(64),
  ADD COLUMN "suspendedAt" TIMESTAMP(3),
  ADD COLUMN "suspendedById" INTEGER,
  ADD COLUMN "suggestedResumeDate" DATE,
  ADD COLUMN "suspensionRequiresClosure" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "resumptionCommunication" TEXT;

-- AddForeignKey
ALTER TABLE "InspectionVisit"
  ADD CONSTRAINT "InspectionVisit_suspendedById_fkey"
  FOREIGN KEY ("suspendedById") REFERENCES "User"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
