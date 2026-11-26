#!/usr/bin/env bash
# Local development database (Postgres 16 on port 5433). Rebuilds the "farito" database from the SQL files.
# In production use Supabase and run the same SQL files in order.
set -euo pipefail
cd "$(dirname "$0")/.."
BIN=/usr/lib/postgresql/16/bin; D=${FARITO_PGDIR:-/tmp/farito-pg}; PORT=5433
if [ ! -d "$D/data" ]; then mkdir -p "$D"; chown postgres "$D"; su postgres -c "$BIN/initdb -D $D/data >/dev/null"; fi
if ! su postgres -c "$BIN/pg_ctl -D $D/data status" >/dev/null 2>&1; then su postgres -c "$BIN/pg_ctl -D $D/data -o '-p $PORT -k /tmp' -l $D/log start" >/dev/null; sleep 2; fi
P="psql -h /tmp -p $PORT -U postgres -q -v ON_ERROR_STOP=1"
$P -d postgres -c "drop database if exists farito" -c "create database farito"
$P -d farito -c "create schema if not exists auth; create or replace function auth.uid() returns uuid language sql as \$\$ select coalesce(nullif(current_setting('request.jwt.claim.sub',true),''), (nullif(current_setting('request.jwt.claims',true),'')::jsonb ->> 'sub'))::uuid \$\$; do \$\$ begin create role authenticated; exception when duplicate_object then null; end \$\$;"
for f in ../schema.sql ../seed_punta_cala.sql db/002_app.sql db/003_layout.sql db/004_features.sql; do $P -d farito -f "$f"; done
node scripts/seed-staff.mjs
echo "database ready: postgres://postgres@localhost:$PORT/farito (socket dir /tmp)"
