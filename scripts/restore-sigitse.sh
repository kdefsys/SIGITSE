#!/usr/bin/env bash
set -euo pipefail

# Uso:
#   DATABASE_URL="postgresql://..." ./scripts/restore-sigitse.sh <backup_dir> --confirm-restore [uploads_dir]

BACKUP_DIR="${1:-}"
CONFIRM_FLAG="${2:-}"
TARGET_UPLOADS_DIR="${3:-./sigitse-backend/uploads}"

if [[ -z "${BACKUP_DIR}" || "${CONFIRM_FLAG}" != "--confirm-restore" ]]; then
  echo "Uso: DATABASE_URL=... $0 <directorio_respaldo> --confirm-restore [uploads_dir]" >&2
  exit 1
fi

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "Error: define DATABASE_URL de destino antes de restaurar." >&2
  exit 1
fi

if [[ ! -f "${BACKUP_DIR}/db.dump" || ! -f "${BACKUP_DIR}/SHA256SUMS" ]]; then
  echo "Error: el directorio ${BACKUP_DIR} no contiene db.dump y SHA256SUMS." >&2
  exit 1
fi

echo "Verificando integridad SHA-256 en ${BACKUP_DIR}..."
(
  cd "${BACKUP_DIR}"
  sha256sum -c SHA256SUMS
)

echo "Restaurando base de datos PostgreSQL..."
pg_restore \
  --clean \
  --if-exists \
  --no-owner \
  --no-privileges \
  --dbname="${DATABASE_URL}" \
  "${BACKUP_DIR}/db.dump"

if [[ -f "${BACKUP_DIR}/uploads.tar.gz" ]]; then
  echo "Restaurando archivos adjuntos en ${TARGET_UPLOADS_DIR}..."
  mkdir -p "${TARGET_UPLOADS_DIR}"
  tar -xzf "${BACKUP_DIR}/uploads.tar.gz" -C "${TARGET_UPLOADS_DIR}"
fi

echo "Restauración completada y verificada."
