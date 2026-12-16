ALTER TABLE "User"
ADD COLUMN "documentType" VARCHAR(2),
ADD COLUMN "documentNumber" VARCHAR(20),
ADD COLUMN "address" TEXT,
ADD COLUMN "phone" TEXT,
ADD COLUMN "phoneCountry" VARCHAR(2);

CREATE UNIQUE INDEX "User_documentType_documentNumber_key"
ON "User"("documentType", "documentNumber");
