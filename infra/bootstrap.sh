#!/bin/bash
set -euo pipefail
umask 077
cd /opt/oracle-finance
source secrets.env
docker network inspect finance >/dev/null 2>&1 || docker network create finance
docker volume create oracle-finance-data
IMAGE=container-registry.oracle.com/database/free:latest-lite
docker pull "$IMAGE" || { IMAGE=container-registry.oracle.com/database/free:latest; docker pull "$IMAGE"; }
docker rm -f oracle-finance finance-api finance-https 2>/dev/null || true
docker run -d --name oracle-finance --restart unless-stopped --network finance --shm-size=1g \
  --env-file oracle.env -v oracle-finance-data:/opt/oracle/oradata "$IMAGE"
ready=false
for i in $(seq 1 90); do
  if docker logs oracle-finance 2>&1 | grep 'DATABASE IS READY TO USE' >/dev/null; then ready=true; break; fi
  sleep 10
done
if [ "$ready" != true ]; then echo "Oracle no estuvo listo en 15 minutos" >&2; exit 1; fi
docker cp backend/seed.sql oracle-finance:/tmp/seed.sql
docker exec -i -e NLS_LANG=AMERICAN_AMERICA.AL32UTF8 oracle-finance sqlplus -s / as sysdba <<SQL
SET ECHO OFF
SET VERIFY OFF
@/tmp/seed.sql $OP_PASSWORD $DW_PASSWORD $DB_PASSWORD
SQL
docker cp backend/migrate-writes.sql oracle-finance:/tmp/migrate-writes.sql
docker exec -i -e NLS_LANG=AMERICAN_AMERICA.AL32UTF8 oracle-finance sqlplus -s / as sysdba <<SQL
SET ECHO OFF
SET VERIFY OFF
@/tmp/migrate-writes.sql $WRITER_PASSWORD
SQL
docker exec -u 0 oracle-finance rm -f /tmp/seed.sql /tmp/migrate-writes.sql
docker run --rm -v /opt/oracle-finance/backend:/app -w /app node:22-bookworm-slim sh -c 'npm ci && npm run build && npm test'
docker run -d --name finance-api --restart unless-stopped --network finance \
  --env-file api.env --read-only --tmpfs /tmp:rw,noexec,nosuid,size=32m \
  --cap-drop ALL --security-opt no-new-privileges -v /opt/oracle-finance/backend:/app:ro \
  -w /app node:22-bookworm-slim node server.mjs
cat > Caddyfile <<EOF
$DEMO_HOST {
  reverse_proxy finance-api:8080
}
EOF
docker run -d --name finance-https --restart unless-stopped --network finance \
  -p 80:80 -p 443:443 -v /opt/oracle-finance/Caddyfile:/etc/caddy/Caddyfile:ro \
  -v finance-caddy-data:/data -v finance-caddy-config:/config caddy:2
echo "Servicios iniciados"
