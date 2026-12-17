ALTER TYPE "RequestStatus" ADD VALUE IF NOT EXISTS 'SUBSANACION_DOCUMENTAL';
ALTER TYPE "RequestStatus" ADD VALUE IF NOT EXISTS 'DOCUMENTOS_SUBSANADOS';

ALTER TYPE "DocumentType" ADD VALUE IF NOT EXISTS 'SUBSANACION_DOCUMENTAL';

CREATE TYPE "DocumentRequirementStatus" AS ENUM ('ABIERTO', 'RESPONDIDO', 'ACEPTADO', 'RECHAZADO', 'VENCIDO_CERRADO');
CREATE TYPE "DocumentObservationStatus" AS ENUM ('PENDIENTE', 'ACEPTADA', 'MANTENIDA');

CREATE TABLE "DocumentRequirement" (
  "id" SERIAL NOT NULL,
  "itseRequestId" INTEGER NOT NULL,
  "status" "DocumentRequirementStatus" NOT NULL DEFAULT 'ABIERTO',
  "summary" TEXT,
  "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "dueAt" DATE NOT NULL,
  "createdById" INTEGER,
  "responseText" TEXT,
  "respondedAt" TIMESTAMP(3),
  "respondedById" INTEGER,
  "isLate" BOOLEAN NOT NULL DEFAULT false,
  "resolutionSummary" TEXT,
  "resolvedAt" TIMESTAMP(3),
  "resolvedById" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "DocumentRequirement_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "DocumentObservation" (
  "id" SERIAL NOT NULL,
  "documentRequirementId" INTEGER NOT NULL,
  "targetField" TEXT NOT NULL,
  "defect" TEXT NOT NULL,
  "requestedCorrection" TEXT NOT NULL,
  "authorId" INTEGER,
  "resolutionStatus" "DocumentObservationStatus" NOT NULL DEFAULT 'PENDIENTE',
  "resolutionNote" TEXT,
  "resolvedAt" TIMESTAMP(3),
  "resolvedById" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "DocumentObservation_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "Document"
  ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "documentRequirementId" INTEGER;

CREATE UNIQUE INDEX "DocumentRequirement_itseRequestId_key" ON "DocumentRequirement"("itseRequestId");
CREATE INDEX "DocumentObservation_documentRequirementId_id_idx" ON "DocumentObservation"("documentRequirementId", "id");

ALTER TABLE "DocumentRequirement"
  ADD CONSTRAINT "DocumentRequirement_itseRequestId_fkey" FOREIGN KEY ("itseRequestId") REFERENCES "ItseRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "DocumentRequirement_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "DocumentRequirement_respondedById_fkey" FOREIGN KEY ("respondedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "DocumentRequirement_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "DocumentObservation"
  ADD CONSTRAINT "DocumentObservation_documentRequirementId_fkey" FOREIGN KEY ("documentRequirementId") REFERENCES "DocumentRequirement"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "DocumentObservation_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "DocumentObservation_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Document"
  ADD CONSTRAINT "Document_documentRequirementId_fkey" FOREIGN KEY ("documentRequirementId") REFERENCES "DocumentRequirement"("id") ON DELETE SET NULL ON UPDATE CASCADE;
