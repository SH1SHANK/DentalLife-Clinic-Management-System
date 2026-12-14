#!/usr/bin/env bash
# DentalLife daily backup (Phase 13.6.2 Batch B).
#
# Creates an encrypted PostgreSQL custom-format dump covering the auth,
# public and internal schemas (identities, clinical data, staff, audit
# history, constraints/policies/functions), then optionally copies it to a
# SEPARATE R2 backup bucket (never the live patient-files bucket).
#
# Required environment (from the operator's secret store — never committed):
#   SUPABASE_DB_URL       Postgres connection string (pooler or direct)
#   BACKUP_PASSPHRASE     openssl passphrase for the encrypted artifact
# Optional:
#   BACKUP_DIR            Local directory (default: ./backups)
#   BACKUP_RETENTION_DAYS Local pruning horizon (default: 7; the remote
#                         bucket lifecycle should retain 35 days)
#   R2_BACKUP_BUCKET      e.g. dentallife-backups (must exist; operator-created)
#   R2_S3_ENDPOINT        e.g. https://<account-id>.r2.cloudflarestorage.com
#   AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY   R2 S3 credentials (backup-scoped)
#
# Restore is documented in docs/RECOVERY_RUNBOOK.md and has NOT been
# exercised yet — do not describe backups as recoverable until an isolated
# restore is demonstrated with explicit authorization.
set -euo pipefail

: "${SUPABASE_DB_URL:?SUPABASE_DB_URL is required}"
: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE is required}"

BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-7}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT="$BACKUP_DIR/dentallife-$STAMP.dump"
ENC="$OUT.enc"

mkdir -p "$BACKUP_DIR"

echo "Dumping auth, public and internal schemas..."
if command -v pg_dump >/dev/null 2>&1; then
  pg_dump "$SUPABASE_DB_URL" --format=custom --no-owner --no-privileges \
    --schema=auth --schema=public --schema=internal \
    --file="$OUT"
else
  # Fallback: pinned PostgreSQL 17 client in a container.
  docker run --rm -v "$PWD/$BACKUP_DIR:/backup" postgres:17-alpine \
    pg_dump "$SUPABASE_DB_URL" --format=custom --no-owner --no-privileges \
      --schema=auth --schema=public --schema=internal \
      --file="/backup/$(basename "$OUT")"
fi
test -s "$OUT"

echo "Encrypting..."
openssl enc -aes-256-cbc -salt -pbkdf2 -iter 200000 \
  -in "$OUT" -out "$ENC" -pass env:BACKUP_PASSPHRASE
rm -f "$OUT"
test -s "$ENC"

# Integrity checksum (Pass II WS10.1): verify after download with
# `sha256sum -c dentallife-<stamp>.dump.enc.sha256` before decrypting.
SHA="$(openssl dgst -sha256 "$ENC" | awk '{print $NF}')"
printf '%s  %s\n' "$SHA" "$(basename "$ENC")" > "$ENC.sha256"
test -s "$ENC.sha256"

if [ -n "${R2_BACKUP_BUCKET:-}" ]; then
  : "${R2_S3_ENDPOINT:?R2_S3_ENDPOINT is required when R2_BACKUP_BUCKET is set}"
  echo "Uploading to r2://$R2_BACKUP_BUCKET/daily/..."
  AWS_ENDPOINT_URL_S3="$R2_S3_ENDPOINT" \
    aws s3 cp "$ENC" "s3://$R2_BACKUP_BUCKET/daily/$(basename "$ENC")" \
    --only-show-errors
  AWS_ENDPOINT_URL_S3="$R2_S3_ENDPOINT" \
    aws s3 cp "$ENC.sha256" "s3://$R2_BACKUP_BUCKET/daily/$(basename "$ENC").sha256" \
    --only-show-errors
else
  echo "WARNING: R2_BACKUP_BUCKET not set — backup stays local only ($ENC)."
fi

# Local retention pruning (remote bucket lifecycle handles remote copies).
find "$BACKUP_DIR" -name 'dentallife-*.dump.enc' -type f -mtime "+$RETENTION_DAYS" -delete

echo "Backup complete: $ENC"
