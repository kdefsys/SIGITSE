#!/usr/bin/env bash
set -euo pipefail

# Uso: DATABASE_URL="postgresql://..." ./scripts/backup-sigitse.sh [destino_dir] [uploads_dir]

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "Error: define DATABASE_URL antes de ejecutar el respaldo." >&2
  exit 1
fi

TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BASE_BACKUP_DIR="${1:-./backups}"
UPLOADS_DIR="${2:-./sigitse-backend/uploads}"
TARGET_DIR="${BASE_BACKUP_DIR}/${TIMESTAMP}"

mkdir -p "${TARGET_DIR}"

echo "Generando respaldo de PostgreSQL en ${TARGET_DIR}/db.dump..."
pg_dump --format=custom --no-owner --no-privileges --dbname="${DATABASE_URL}" --file="${TARGET_DIR}/db.dump"

if [[ -d "${UPLOADS_DIR}" ]]; then
  echo "Empaquetando archivos locales desde ${UPLOADS_DIR}..."
  tar -czf "${TARGET_DIR}/uploads.tar.gz" -C "${UPLOADS_DIR}" .
else
  echo "Directorio ${UPLOADS_DIR} no existe; se omite archivo tar local (aplica si usas R2)."
fi

(
  cd "${TARGET_DIR}"
  sha256sum db.dump $( [[ -f uploads.tar.gz ]] && echo uploads.tar.gz ) > SHA256SUMS
)

echo "Respaldo completado correctamente en: ${TARGET_DIR}"
