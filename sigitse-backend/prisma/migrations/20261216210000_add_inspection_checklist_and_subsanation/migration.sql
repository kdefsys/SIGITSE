ALTER TABLE "ItseRequest"
  ADD COLUMN "inspectionChecklist" JSONB,
  ADD COLUMN "reviewObservation" TEXT,
  ADD COLUMN "reviewCategories" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "subsanationNote" TEXT,
  ADD COLUMN "subsanationSubmittedAt" TIMESTAMP(3);
