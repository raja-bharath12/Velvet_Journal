#!/usr/bin/env bash
# Daily rotated backup for Velvet Journal (SQLite + uploads), keeps last 7 snapshots.
set -euo pipefail

DATA_DIR="${DIARY_DATA_DIR:-/var/lib/velvet-journal/data}"
UPLOADS_DIR="${DIARY_UPLOADS_DIR:-/var/lib/velvet-journal/uploads}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/velvet-journal}"
STAMP="$(date -u +%Y%m%d-%H%M%S)"
TMP_DB="${BACKUP_DIR}/diary-${STAMP}.db"

mkdir -p "${BACKUP_DIR}"
sqlite3 "${DATA_DIR}/diary.db" ".backup '${TMP_DB}'"
tar -czf "${BACKUP_DIR}/velvet-journal-${STAMP}.tar.gz" -C "${BACKUP_DIR}" "diary-${STAMP}.db" -C "$(dirname "${UPLOADS_DIR}")" "$(basename "${UPLOADS_DIR}")"
rm -f "${TMP_DB}"

# Retain only the 7 most recent backups
ls -1t "${BACKUP_DIR}"/velvet-journal-*.tar.gz 2>/dev/null | tail -n +8 | xargs -r rm -f
echo "Backup saved: ${BACKUP_DIR}/velvet-journal-${STAMP}.tar.gz"
