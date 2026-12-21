#!/usr/bin/env bash
set -euo pipefail
: "${BACKUP_KEY:?}" "${1:?encrypted backup path}"
# Test only in a new, unexposed database. The source credentials never enter this container.
id=$(docker run -d --rm --network none -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=verify postgres:16-alpine)
trap 'docker rm -f "$id" >/dev/null 2>&1 || true' EXIT
for _ in {1..60}; do
  if docker exec "$id" pg_isready -h 127.0.0.1 -U postgres -d verify >/dev/null; then break; fi
  sleep 1
done
gpg --batch --pinentry-mode loopback --passphrase-fd 3 --decrypt "$1" 3<<<"$BACKUP_KEY" |
  docker exec -i "$id" pg_restore -U postgres -d verify --no-owner --no-acl --single-transaction --exit-on-error
docker exec "$id" psql -U postgres -d verify -At -v ON_ERROR_STOP=1 -c \
  "SELECT 1 FROM schema_migrations WHERE version='007_business_operations'" | grep -qx 1
docker exec "$id" psql -U postgres -d verify -v ON_ERROR_STOP=1 -c \
  'SELECT 1 FROM organisations, inspection_bookings, sms_outbox, business_mail, business_billing LIMIT 0' >/dev/null
echo 'PASS isolated encrypted database restore'
