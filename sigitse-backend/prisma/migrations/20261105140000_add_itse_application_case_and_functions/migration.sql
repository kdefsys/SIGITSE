CREATE TYPE "ItseApplicationCase" AS ENUM ('NO_REQUIERE_LICENCIA', 'CERTIFICADO_NO_RENOVADO', 'MODIFICACION_AMPLIACION');
CREATE TYPE "EstablishmentFunction" AS ENUM ('ALMACEN', 'COMERCIO', 'EDUCACION', 'ENCUENTRO', 'HOSPEDAJE', 'INDUSTRIAL', 'OFICINAS_ADMINISTRATIVAS', 'SALUD');

ALTER TABLE "ItseRequest"
ADD COLUMN "applicationCase" "ItseApplicationCase",
ADD COLUMN "establishmentFunctions" "EstablishmentFunction"[] NOT NULL DEFAULT ARRAY[]::"EstablishmentFunction"[];
