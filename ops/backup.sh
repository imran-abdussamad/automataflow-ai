#!/usr/bin/env bash
set -euo pipefail
umask 077
: "${PGHOST:?}" "${PGUSER:?}" "${PGDATABASE:?}" "${BACKUP_KEY:?}" "${1:?output path}"
[[ ${#BACKUP_KEY} -ge 32 && ! -e "$1" ]]
if [[ "$PGHOST" != localhost && "$PGHOST" != 127.0.0.1 ]]; then
  [[ "${PGSSLMODE:-}" == verify-full ]]
fi
tmp=$(mktemp "$1.XXXXXX")
trap 'rm -f "$tmp"' EXIT
# Plaintext stays in a pipe. Credentials are passed through environment variables or file descriptors.
docker run --rm --network host -e PGHOST -e PGUSER -e PGDATABASE -e PGPORT -e PGSSLMODE -e PGPASSWORD \
  -e PGSSLROOTCERT=/etc/ssl/certs/ca-certificates.crt postgres:16-alpine pg_dump --no-password --format=custom --no-owner --no-acl |
  gpg --batch --yes --pinentry-mode loopback --passphrase-fd 3 --symmetric --cipher-algo AES256 \
    --output "$tmp" 3<<<"$BACKUP_KEY"
test -s "$tmp"
mv "$tmp" "$1"
