#!/usr/bin/env bash
# DentalLife backup secret setup (operator-run, interactive).
#
# The dentallife-backups R2 bucket (35-day lifecycle) already exists.
# This wizard collects the remaining backup credentials and stores them
# as GitHub Actions secrets via `gh`. Values are read with hidden input,
# never echoed, and never written to disk by this script. Run it once:
#
#   bash scripts/setup-backup-secrets.sh
#
# Afterwards dispatch the backups from the repo:
#   gh workflow run backup.yml
#   gh workflow run backup-restore-test.yml   # isolated restore proof
set -euo pipefail

cd "$(dirname "$0")/.."

command -v gh >/dev/null 2>&1 || { echo "ERROR: gh CLI not found or not authenticated. Run: gh auth login" >&2; exit 1; }
gh auth status >/dev/null 2>&1 || { echo "ERROR: gh is not authenticated. Run: gh auth login" >&2; exit 1; }

prompt_secret() {
  local var_name="$1" label="$2"
  local value=""
  read -rsp "$label: " value || true
  echo >&2
  if [ -z "$value" ]; then
    echo "ERROR: $var_name was empty; aborting without changes." >&2
    exit 1
  fi
  printf '%s' "$value"
}

echo "== DentalLife backup secrets setup =="
echo "Values are stored only as GitHub Actions secrets for this repository."
echo

# 1. Database connection string (direct, port 5432).
echo "1) SUPABASE_DB_URL"
echo "   Supabase dashboard → Project Settings → Database → Connection string"
echo "   (URI, direct connection on port 5432, user postgres.<project-ref>)."
DB_URL="$(prompt_secret SUPABASE_DB_URL "   Paste the connection string (hidden)")"
case "$DB_URL" in
  postgresql://*|postgres://*) ;;
  *) echo "ERROR: expected a postgresql:// connection string." >&2; exit 1 ;;
esac

# 2. Backup passphrase (generate or supply; store in password manager!).
echo
echo "2) BACKUP_PASSPHRASE"
echo "   Encrypts every backup. Losing it equals losing the backups."
echo "   Store it in your password manager SEPARATELY from the R2 credentials."
read -rp "   Generate a strong passphrase now? [Y/n] " gen_resp
case "$gen_resp" in
  n|N)
    PASSPHRASE="$(prompt_secret BACKUP_PASSPHRASE "   Paste your passphrase (hidden)")"
    ;;
  *)
    PASSPHRASE="$(openssl rand -base64 32)"
    echo "   Generated passphrase (copy it into your password manager NOW):"
    echo
    echo "   $PASSPHRASE"
    echo
    read -rp "   Saved it? Type SAVED to continue: " confirm
    [ "$confirm" = "SAVED" ] || { echo "Aborting — nothing was stored." >&2; exit 1; }
    ;;
esac

# 3. R2 scoped token for the backup bucket only.
echo
echo "3) R2 API token (backup bucket only)"
echo "   Cloudflare dashboard → R2 → Overview → Manage API Tokens → Create token:"
echo "   permissions: Object Read & Write, resources: bucket dentallife-backups ONLY."
ACCESS_KEY_ID="$(prompt_secret AWS_ACCESS_KEY_ID "   Access Key ID (hidden)")"
SECRET_ACCESS_KEY="$(prompt_secret AWS_SECRET_ACCESS_KEY "   Secret Access Key (hidden)")"

# 4. Optional source (read-only) token for the finalized-files sync.
echo
echo "4) OPTIONAL read-only token for patient-files bucket (files sync)"
read -rp "   Enter one now? [y/N] " want_source
SOURCE_ID=""; SOURCE_SECRET=""
if [[ "$want_source" =~ ^[Yy]$ ]]; then
  SOURCE_ID="$(prompt_secret R2_SOURCE_ACCESS_KEY_ID "   Source Access Key ID (hidden)")"
  SOURCE_SECRET="$(prompt_secret R2_SOURCE_SECRET_ACCESS_KEY "   Source Secret Access Key (hidden)")"
fi

# 5. Store secrets.
echo
echo "Storing secrets with gh (names only are printed)..."
printf '%s' "$DB_URL" | gh secret set SUPABASE_DB_URL
printf '%s' "$PASSPHRASE" | gh secret set BACKUP_PASSPHRASE
printf '%s' "dentallife-backups" | gh secret set R2_BACKUP_BUCKET
printf '%s' "https://09ce778eab6582c054b208395c19fa72.r2.cloudflarestorage.com" | gh secret set R2_S3_ENDPOINT
printf '%s' "$ACCESS_KEY_ID" | gh secret set AWS_ACCESS_KEY_ID
printf '%s' "$SECRET_ACCESS_KEY" | gh secret set AWS_SECRET_ACCESS_KEY
if [ -n "$SOURCE_ID" ]; then
  printf '%s' "$SOURCE_ID" | gh secret set R2_SOURCE_ACCESS_KEY_ID
  printf '%s' "$SOURCE_SECRET" | gh secret set R2_SOURCE_SECRET_ACCESS_KEY
fi
unset DB_URL PASSPHRASE ACCESS_KEY_ID SECRET_ACCESS_KEY SOURCE_ID SOURCE_SECRET

echo
echo "Stored secrets:"
gh secret list
echo
echo "Next: dispatch and watch the first backup + isolated restore test:"
echo "  gh workflow run backup.yml"
echo "  gh workflow run backup-restore-test.yml"
