CREATE TYPE "ItseProcedureCode" AS ENUM ('SIG_ITSE_B', 'SIG_ITSE_M');
CREATE TYPE "PaymentStatus" AS ENUM ('REGISTRADO', 'ANULADO');

ALTER TABLE "ItseRequest"
ADD COLUMN "procedureCode" "ItseProcedureCode";

DROP INDEX IF EXISTS "Payment_itseRequestId_key";

ALTER TABLE "Payment"
ADD COLUMN "procedureCode" "ItseProcedureCode",
ADD COLUMN "status" "PaymentStatus" NOT NULL DEFAULT 'REGISTRADO',
ADD COLUMN "annulledAt" TIMESTAMP(3),
ADD COLUMN "annulmentReason" TEXT,
ADD COLUMN "idempotencyKey" TEXT,
ADD COLUMN "annulmentIdempotencyKey" TEXT;

CREATE INDEX "Payment_itseRequestId_createdAt_idx" ON "Payment"("itseRequestId", "createdAt");
CREATE UNIQUE INDEX "Payment_itseRequestId_idempotencyKey_key" ON "Payment"("itseRequestId", "idempotencyKey");
CREATE UNIQUE INDEX "Payment_itseRequestId_annulmentIdempotencyKey_key" ON "Payment"("itseRequestId", "annulmentIdempotencyKey");
CREATE UNIQUE INDEX "Payment_active_request_key" ON "Payment"("itseRequestId") WHERE "status" = 'REGISTRADO';
