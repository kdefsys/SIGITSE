CREATE TYPE "InspectionResult" AS ENUM ('CONFORME', 'CON_OBSERVACIONES');

ALTER TABLE "ItseRequest"
ADD COLUMN "inspectionResult" "InspectionResult",
ADD COLUMN "inspectionObservation" TEXT,
ADD COLUMN "inspectionRespondedAt" TIMESTAMP(3);
