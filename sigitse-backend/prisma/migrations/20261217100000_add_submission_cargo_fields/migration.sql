ALTER TABLE "ItseRequest"
  ADD COLUMN "expedienteNumber" TEXT,
  ADD COLUMN "submittedAt" TIMESTAMP(3),
  ADD COLUMN "submissionIdempotencyKey" TEXT,
  ADD COLUMN "submittedSnapshot" JSONB;

CREATE UNIQUE INDEX "ItseRequest_expedienteNumber_key" ON "ItseRequest"("expedienteNumber");

UPDATE "ItseRequest"
SET
  "expedienteNumber" = 'EXP-' || EXTRACT(YEAR FROM ("startedAt" AT TIME ZONE 'America/Lima'))::int || '-' || LPAD("id"::text, 6, '0'),
  "submittedAt" = "startedAt"
WHERE "startedAt" IS NOT NULL
  AND "expedienteNumber" IS NULL
  AND "status" IN ('PENDIENTE', 'EN_REVISION', 'OBSERVADO', 'APROBADO');
