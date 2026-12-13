#!/bin/bash
# Applies the write-model migration, rebuilds the UI bundle and recreates the API container with fresh env.
set -euo pipefail
umask 077
cd /opt/oracle-finance
source secrets.env
docker stop finance-api >/dev/null 2>&1 || true
if [ "${RESEED:-0}" = "1" ]; then
  docker cp backend/seed.sql oracle-finance:/tmp/seed.sql
  docker exec -i -e NLS_LANG=AMERICAN_AMERICA.AL32UTF8 oracle-finance sqlplus -s / as sysdba <<SQL
SET ECHO OFF
SET VERIFY OFF
@/tmp/seed.sql $OP_PASSWORD $DW_PASSWORD $DB_PASSWORD
SQL
  docker exec -u 0 oracle-finance rm -f /tmp/seed.sql
fi
docker cp backend/migrate-writes.sql oracle-finance:/tmp/migrate-writes.sql
docker exec -i -e NLS_LANG=AMERICAN_AMERICA.AL32UTF8 oracle-finance sqlplus -s / as sysdba <<SQL
SET ECHO OFF
SET VERIFY OFF
@/tmp/migrate-writes.sql $WRITER_PASSWORD
SQL
docker exec -u 0 oracle-finance rm -f /tmp/migrate-writes.sql
docker run --rm -v /opt/oracle-finance/backend:/app -w /app node:22-bookworm-slim sh -c 'npm ci && npm run build && npm test'
docker rm -f finance-api 2>/dev/null || true
docker run -d --name finance-api --restart unless-stopped --network finance \
  --env-file api.env --read-only --tmpfs /tmp:rw,noexec,nosuid,size=32m \
  --cap-drop ALL --security-opt no-new-privileges -v /opt/oracle-finance/backend:/app:ro \
  -w /app node:22-bookworm-slim node server.mjs
for i in $(seq 1 20); do
  if docker logs finance-api 2>&1 | grep 'API Oracle iniciada' >/dev/null; then echo "API lista"; exit 0; fi
  if [ "$(docker inspect -f '{{.State.Running}}' finance-api)" != true ]; then docker logs --tail 30 finance-api >&2; exit 1; fi
  sleep 2
done
docker logs --tail 30 finance-api >&2
exit 1
