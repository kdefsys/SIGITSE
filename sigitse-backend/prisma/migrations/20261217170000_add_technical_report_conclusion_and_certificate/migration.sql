CREATE TYPE "ConclusionRoute" AS ENUM (
  'ORDINARIO_FAVORABLE',
  'ORDINARIO_DESFAVORABLE',
  'CIERRE_DOCUMENTAL',
  'CIERRE_RIESGO_FUERA_ALCANCE'
);

CREATE TABLE "TechnicalReport" (
  "id" SERIAL NOT NULL,
  "itseRequestId" INTEGER NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "reportNumber" TEXT NOT NULL,
  "result" "InspectionResult" NOT NULL,
  "snapshot" JSONB NOT NULL,
  "sha256" TEXT NOT NULL,
  "photoCount" INTEGER NOT NULL DEFAULT 0,
  "generatedById" INTEGER,
  "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "TechnicalReport_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ConclusionDocument" (
  "id" SERIAL NOT NULL,
  "itseRequestId" INTEGER NOT NULL,
  "documentNumber" TEXT NOT NULL,
  "route" "ConclusionRoute" NOT NULL,
  "outcome" "RequestStatus" NOT NULL,
  "motivation" TEXT NOT NULL,
  "technicalReportId" INTEGER,
  "snapshot" JSONB NOT NULL,
  "issuedById" INTEGER,
  "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ConclusionDocument_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ItseCertificate" (
  "id" SERIAL NOT NULL,
  "itseRequestId" INTEGER NOT NULL,
  "conclusionDocumentId" INTEGER NOT NULL,
  "technicalReportId" INTEGER NOT NULL,
  "certificateNumber" TEXT NOT NULL,
  "verificationCode" TEXT NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "issuedDate" DATE NOT NULL,
  "expiresAt" DATE NOT NULL,
  "renewalReferenceDate" DATE NOT NULL,
  "snapshot" JSONB NOT NULL,

  CONSTRAINT "ItseCertificate_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TechnicalReport_reportNumber_key" ON "TechnicalReport"("reportNumber");
CREATE UNIQUE INDEX "TechnicalReport_itseRequestId_version_key" ON "TechnicalReport"("itseRequestId", "version");
CREATE INDEX "TechnicalReport_itseRequestId_version_idx" ON "TechnicalReport"("itseRequestId", "version");

CREATE UNIQUE INDEX "ConclusionDocument_itseRequestId_key" ON "ConclusionDocument"("itseRequestId");
CREATE UNIQUE INDEX "ConclusionDocument_documentNumber_key" ON "ConclusionDocument"("documentNumber");

CREATE UNIQUE INDEX "ItseCertificate_itseRequestId_key" ON "ItseCertificate"("itseRequestId");
CREATE UNIQUE INDEX "ItseCertificate_conclusionDocumentId_key" ON "ItseCertificate"("conclusionDocumentId");
CREATE UNIQUE INDEX "ItseCertificate_certificateNumber_key" ON "ItseCertificate"("certificateNumber");
CREATE UNIQUE INDEX "ItseCertificate_verificationCode_key" ON "ItseCertificate"("verificationCode");

ALTER TABLE "TechnicalReport"
  ADD CONSTRAINT "TechnicalReport_itseRequestId_fkey" FOREIGN KEY ("itseRequestId") REFERENCES "ItseRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "TechnicalReport_generatedById_fkey" FOREIGN KEY ("generatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ConclusionDocument"
  ADD CONSTRAINT "ConclusionDocument_itseRequestId_fkey" FOREIGN KEY ("itseRequestId") REFERENCES "ItseRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "ConclusionDocument_technicalReportId_fkey" FOREIGN KEY ("technicalReportId") REFERENCES "TechnicalReport"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "ConclusionDocument_issuedById_fkey" FOREIGN KEY ("issuedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ItseCertificate"
  ADD CONSTRAINT "ItseCertificate_itseRequestId_fkey" FOREIGN KEY ("itseRequestId") REFERENCES "ItseRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "ItseCertificate_conclusionDocumentId_fkey" FOREIGN KEY ("conclusionDocumentId") REFERENCES "ConclusionDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "ItseCertificate_technicalReportId_fkey" FOREIGN KEY ("technicalReportId") REFERENCES "TechnicalReport"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
