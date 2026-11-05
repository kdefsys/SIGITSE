CREATE TYPE "ApplicantCondition" AS ENUM ('PROPIETARIO', 'REPRESENTANTE_LEGAL', 'CONDUCTOR_ADMINISTRADOR');

ALTER TABLE "ItseRequest"
ADD COLUMN "applicantCondition" "ApplicantCondition",
ADD COLUMN "applicantAddress" TEXT;
