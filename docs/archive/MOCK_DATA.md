> **Archived:** seeding is disabled (`seed.enabled: false`); the SQL below targets pre-Phase-12 tables and must not be run. Kept for history only.

# Mock data: markers, removal, and re-seeding

> Historical, pre-Phase 12 instructions. Seeding is disabled. Do not run the old seed or removal SQL on the consolidated schema.

This project's Supabase database is seeded with a synthetic Chennai / Tamil Nadu clinic dataset for local development and demos. This file is the contract future agents must follow before inserting or deleting rows.

- Seed script: [`supabase/seed/mock-data.sql`](../../supabase/seed/mock-data.sql) (configured as the canonical local seed in `supabase/config.jsonc` `db.seed.sql_paths` for `supabase db reset`)
- Project ref: `ivuxbezewdyteqzeizvx`

## Marker contract

Always identify mock rows by these markers — never by "looks fake".

| Data | Marker |
| --- | --- |
| Patients | `email like '%@example.com'`, OP numbers `2026-0501` … `2026-0512`, ids `a1111111-1111-4111-8111-1111111111XX` |
| Appointments / visits / treatments | Linked to a patient with a `@example.com` email |
| Access requests | `email like '%@example.com'` |

Real clinic data never uses `@example.com`. If you seed new mock rows, keep that email convention and add the OP numbers to this file.

## What the seed contains

- 12 patients across Chennai localities (Mylapore, Velachery, T. Nagar, Triplicane, Tambaram, Anna Nagar, Porur, Besant Nagar, Chepauk, Chromepet, Nungambakkam, Guindy) with Indian mobile numbers, Tamil/Urdu language notes, and realistic medical alerts.
- 10 appointments today (9 AM–7 PM IST) + 6 over the next week. Statuses are derived at seed time from `now()`: past slots become `completed`; explicit `no_show` and `cancelled` rows are fixed.
- 4 clinical visits, 6 treatments, and 3 pending access requests.
- Untouched: `clinics`, `clinic_members`, `users`, `google_calendar_connections`, `google_calendar_sync_jobs`.

## Safety rules

1. This dataset is for development/demo only. Never run the seed or the removal SQL on a clinic's live production data.
2. Removal deletes only marker-matching rows. Never use `truncate`, and never delete `patients` by count or date.
3. Delete in foreign-key order; `appointments` and `visits` reference `patients`.
4. Do not delete or modify `clinics`, `clinic_members`, `users`, or `auth.users` — they are account infrastructure, not mock data.
5. MCP `execute_sql` runs as the database owner and bypasses RLS. The app still reads through RLS, so seeded rows are visible to signed-in clinic staff only.
6. Approving the seeded access requests creates real account state; do not approve them unless you intend that.

## Removal (FK-safe, marker-scoped)

Run as one batch via Supabase MCP (`execute_sql`) or `psql`:

```sql
begin;

delete from public.google_calendar_sync_jobs
where appointment_id in (
  select a.id from public.appointments a
  join public.patients p on p.id = a.patient_id
  where p.email like '%@example.com'
);

delete from public.patient_files
where patient_id in (select id from public.patients where email like '%@example.com');

delete from public.visits
where patient_id in (select id from public.patients where email like '%@example.com');

delete from public.treatments
where patient_id in (select id from public.patients where email like '%@example.com');

delete from public.appointments
where patient_id in (select id from public.patients where email like '%@example.com');

delete from public.patients
where email like '%@example.com';

delete from public.access_requests
where email like '%@example.com';

commit;
```

Verify the database is back to its pre-seed state:

```sql
select
  (select count(*) from public.patients) as patients,
  (select count(*) from public.appointments) as appointments,
  (select count(*) from public.visits) as visits,
  (select count(*) from public.treatments) as treatments,
  (select count(*) from public.access_requests) as access_requests;
```

Expected after cleanup on a fresh database: `0, 0, 0, 0, 0`. If any non-zero counts remain, inspect those rows before deleting anything else — they may be real data.

## Re-seeding

The seed is idempotent: every insert is guarded by `not exists`. Re-running it does not duplicate rows.

- **Supabase MCP**: pass the contents of `supabase/seed/mock-data.sql` to `mcp__supabase__execute_sql` (one statement group at a time if the client enforces a single statement).
- **psql**: `psql "$DATABASE_URL" -f supabase/seed/mock-data.sql`.

After seeding, verify:

```sql
select
  (select count(*) from public.patients) as patients,          -- 12
  (select count(*) from public.appointments) as appointments, -- 16
  (select count(*) from public.appointments
    where start_at::date = (now() at time zone 'Asia/Kolkata')::date) as today, -- 10
  (select count(*) from public.appointments
    where status = 'scheduled'
      and start_at::date > (now() at time zone 'Asia/Kolkata')::date) as upcoming, -- 6
  (select count(*) from public.visits) as visits,               -- 4
  (select count(*) from public.treatments) as treatments,       -- 6
  (select count(*) from public.access_requests
    where status = 'pending') as pending_access;                -- 3
```

Counts drift as the day passes (scheduled slots become completed). Treat the numbers above as the shape of the seed, not a permanent invariant.

## Related

- Schema and RLS: [DATABASE.md](../DATABASE.md)
- Security posture: [SECURITY.md](../SECURITY.md)
