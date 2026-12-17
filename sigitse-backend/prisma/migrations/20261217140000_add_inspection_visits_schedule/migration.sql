CREATE TYPE "VisitType" AS ENUM ('INICIAL', 'CONTINUACION', 'VERIFICACION_LEVANTAMIENTO');
CREATE TYPE "VisitStatus" AS ENUM ('PROGRAMADA', 'INICIADA', 'SUSPENDIDA', 'FINALIZADA', 'CANCELADA');

CREATE TABLE "InspectionVisit" (
  "id" SERIAL NOT NULL,
  "itseRequestId" INTEGER NOT NULL,
  "inspectorId" INTEGER NOT NULL,
  "visitType" "VisitType" NOT NULL DEFAULT 'INICIAL',
  "status" "VisitStatus" NOT NULL DEFAULT 'PROGRAMADA',
  "scheduledDate" DATE NOT NULL,
  "startTime" VARCHAR(5) NOT NULL,
  "endTime" VARCHAR(5) NOT NULL,
  "address" TEXT NOT NULL,
  "notes" TEXT,
  "cancelReason" TEXT,
  "originVisitId" INTEGER,
  "scheduledById" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "InspectionVisit_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "InspectionVisit_inspectorId_scheduledDate_status_idx" ON "InspectionVisit"("inspectorId", "scheduledDate", "status");
CREATE INDEX "InspectionVisit_itseRequestId_createdAt_idx" ON "InspectionVisit"("itseRequestId", "createdAt");

ALTER TABLE "InspectionVisit"
  ADD CONSTRAINT "InspectionVisit_itseRequestId_fkey" FOREIGN KEY ("itseRequestId") REFERENCES "ItseRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "InspectionVisit_inspectorId_fkey" FOREIGN KEY ("inspectorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "InspectionVisit_originVisitId_fkey" FOREIGN KEY ("originVisitId") REFERENCES "InspectionVisit"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "InspectionVisit_scheduledById_fkey" FOREIGN KEY ("scheduledById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
