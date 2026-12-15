# Database migrations

Migrations are append-only history. Once a migration has been applied to
the primary project it is never edited, reordered, or squashed — fixes
ship as new forward migrations. (Prepared-but-unapplied migrations may
still be edited before their release window; that is the only exception.)

## Authoring a migration

```bash
supabase start                       # local stack must be running
supabase migration new <snake_name>  # creates supabase/migrations/<timestamp>_<name>.sql
# edit the file: set search_path = '' + fully-qualified names in functions,
# keep grants explicit (revoke from public, grant least privilege)
supabase db reset                    # replay the full chain locally from scratch
supabase test db                     # pgTAP suites must stay green (79 tests)
npm run db:types                     # regenerate TS types from the linked project schema
npm run db:types:check               # expect no diff
```

Conventions in this repo:

- Functions: `security definer` + `set search_path = ''` with
  schema-qualified references; invoker functions only where RLS must apply
  per-caller (e.g. `search_clinical_text`).
- Error contracts: raise `PT400` (validation), `PT404`, `PT409`
  (conflict/stale), or let `42501` surface for privilege failures —
  Edge Functions map these to HTTP centrally.
- Transactions: multi-row clinical writes happen inside RPCs with row
  locks and revision/operation-id checks; see
  [RPC reference](../reference/rpc-functions.md).
- Indexes: justify with an `EXPLAIN` at synthetic scale first; the search
  refactor's pg_trgm expression indexes are the worked example.
- Tests: add/extend a pgTAP suite in `supabase/tests/` in the same change;
  suites run inside transactions and roll back.

## Applying to production

Follow [RELEASE_PROCEDURE.md](../RELEASE_PROCEDURE.md) ordering exactly:
non-retirement migrations first (verify ledger + schema after each),
Edge Functions, Auth config, frontend, retirement drops **last**.
`supabase migration up --linked --yes` applies everything pending —
temporarily move a held-back migration out of `supabase/migrations/`
(and restore it immediately after) when ordering requires staging.

Never `db reset`, reseed, or hand-edit production data to work around a
migration. If a migration fails mid-window, stop, preserve the ledger
state, and forward-fix.
