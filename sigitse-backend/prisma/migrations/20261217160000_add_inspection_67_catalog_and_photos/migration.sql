ALTER TABLE "ItseRequest"
  ADD COLUMN "inspectionCatalogDraft" JSONB;

CREATE TABLE "InspectionPhoto" (
  "id" SERIAL NOT NULL,
  "itseRequestId" INTEGER NOT NULL,
  "visitId" INTEGER,
  "itemCode" VARCHAR(16),
  "caption" TEXT NOT NULL,
  "filename" TEXT NOT NULL,
  "originalName" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "size" INTEGER NOT NULL,
  "path" TEXT NOT NULL,
  "uploadedById" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "InspectionPhoto_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "InspectionPhoto_itseRequestId_createdAt_idx" ON "InspectionPhoto"("itseRequestId", "createdAt");
CREATE INDEX "InspectionPhoto_visitId_idx" ON "InspectionPhoto"("visitId");

ALTER TABLE "InspectionPhoto"
  ADD CONSTRAINT "InspectionPhoto_itseRequestId_fkey" FOREIGN KEY ("itseRequestId") REFERENCES "ItseRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "InspectionPhoto_visitId_fkey" FOREIGN KEY ("visitId") REFERENCES "InspectionVisit"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "InspectionPhoto_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
