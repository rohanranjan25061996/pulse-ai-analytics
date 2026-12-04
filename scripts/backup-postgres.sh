#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKUP_DIR="${PROJECT_ROOT}/.backups"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"
DATABASE_URL="${DATABASE_URL:?Set DATABASE_URL before running the backup}"

if [[ ! "${RETENTION_DAYS}" =~ ^[1-9][0-9]{0,3}$ ]]; then
  echo "BACKUP_RETENTION_DAYS must be an integer from 1 to 999." >&2
  exit 2
fi

umask 077
mkdir -p "${BACKUP_DIR}"
backup_file="${BACKUP_DIR}/pulse-postgres-$(date -u +%Y%m%dT%H%M%SZ).dump"
pass_file="${BACKUP_DIR}/.pgpass-$$"
service_file="${BACKUP_DIR}/.pg_service-$$"

if ! command -v pg_dump >/dev/null 2>&1; then
  echo "pg_dump is required; install the PostgreSQL client tools." >&2
  exit 127
fi

PGPASS_FILE="${pass_file}" PGSERVICE_FILE="${service_file}" node -e '
    const fs = require("node:fs");
    const url = new URL(process.env.DATABASE_URL);
    const escapePassField = (value) => String(value).replaceAll("\\", "\\\\").replaceAll(":", "\\:");
    const configValue = (value) => {
      const text = String(value);
      if (/[\r\n]/.test(text)) throw new Error("Connection settings cannot contain newlines");
      return text.replaceAll("\\", "\\\\").replaceAll("'", "\\'");
    };
    const host = configValue(url.hostname);
    const port = configValue(url.port || "5432");
    const database = configValue(decodeURIComponent(url.pathname.replace(/^\//, "")));
    const user = configValue(decodeURIComponent(url.username));
    const password = decodeURIComponent(url.password);
    fs.writeFileSync(process.env.PGPASS_FILE, `${[host, port, database, user, password].map(escapePassField).join(":")}\n`, { mode: 0o600 });
    const sslmode = configValue(url.searchParams.get("sslmode") || "prefer");
    fs.writeFileSync(process.env.PGSERVICE_FILE, `[pulse_backup]\nhost='${host}'\nport='${port}'\ndbname='${database}'\nuser='${user}'\nsslmode='${sslmode}'\npassfile='${process.env.PGPASS_FILE}'\n`, { mode: 0o600 });
  '
export PGSERVICEFILE="${service_file}"
trap 'rm -f "${pass_file}" "${service_file}"' EXIT
pg_dump --format=custom --no-owner --no-password --dbname="service=pulse_backup" --file="${backup_file}"
chmod 600 "${backup_file}"
find "${BACKUP_DIR}" -maxdepth 1 -type f -name 'pulse-postgres-*.dump' -mtime "+${RETENTION_DAYS}" -delete
echo "Created ${backup_file}; removed matching backups older than ${RETENTION_DAYS} days."
