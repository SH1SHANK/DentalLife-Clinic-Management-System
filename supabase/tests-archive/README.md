# Archived pgTAP suite (pre-Phase-12 schema)

These files were written against the pre-simplification schema
(`public.users`, `internal.google_calendar_sync_jobs`, direct-write
grants). The Phase 12 radical simplification replaced that schema
(`public.staff`, RPC-only writes, fixed Google connection), so every
file here fails at setup against the current database
(`relation "public.users" does not exist`).

They are retained for history only and are not run by
`supabase test db` (which executes `supabase/tests/*.sql`).
Current-schema coverage lives in `../19_pass2_invariants.sql`.
Do not revive these files without rewriting them against
`public.staff` and the RPC-only contract.
