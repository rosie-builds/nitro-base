#!/usr/bin/env bash
# Nitro Base · Supabase backup — dumps the database and archives the storage volume.
#   sudo bash backup.sh [output-dir]
set -Eeuo pipefail
DIR="${1:-/opt/nitro-base/backups}"
STACK="${SUPABASE_DIR:-/opt/nitro-base/supabase}"
STAMP="$(date -u +%Y%m%d-%H%M%S)"
mkdir -p "$DIR"
cd "$STACK"

echo "▸ Dumping database…"
docker compose exec -T db pg_dump -U postgres -d postgres --clean --if-exists \
  | gzip -9 > "$DIR/db-$STAMP.sql.gz"

echo "▸ Archiving storage and functions…"
tar -czf "$DIR/volumes-$STAMP.tar.gz" volumes/storage volumes/functions .env 2>/dev/null || true

echo "✓ Backups written to $DIR"
ls -lh "$DIR" | tail -5
