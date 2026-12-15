# DentalLife database

The Data API exposes `public`, never `internal`. Supabase Auth owns credentials. The linked migration history runs 2026-12-06 → 2026-12-15 (48 files in `supabase/migrations/`, latest `20261215131000_file_cleanup_status`); all are applied to the primary project (verified local = remote, 2026-12-15). See the [release procedure](RELEASE_PROCEDURE.md) for cutover order. New changes ship only as forward migrations — never edit an applied file.

- `staff` joins Auth by primary key. RLS checks active staff and limits directory reads and access-request resolutions to administrators. Ordinary self-service edits cannot set a role or status.
- `patients` has unique OP numbers, contact and medical information, date of birth and a revision. Keep legacy age-only observations without inventing dates of birth. `save_patient_tx` commits patient and treatment edits together. Retry the identical operation ID and input after an uncertain response; resolve stale revisions against the current record before submitting a new edit.
- `appointments` owns start/end instants, status and invitation state. The exclusion constraint serializes overlapping scheduled bookings. A Google failure cannot roll back a booking.
- `visits` records encounters. Completion and finalization are transactional. Amendments retain the previous content, actor, time and reason in `internal.audit_logs`; staff read clinical history through `visit_amendments`.
- `treatments` stores plans. `treatment_sessions` preserves the many-to-many relationship between treatments and visits, including session observations. Patient-aware foreign keys prevent cross-patient associations.
- `patient_files` stores metadata and lifecycle state, never file contents or public URLs. R2 operations use server-only credentials.
- `access_requests` stores applications and decisions. Submission is password-free and Edge-mediated: the public `submit-access-request` function calls the service-role-only `submit_access_request` RPC, which enforces a global quota under an advisory lock and never discloses staff status.
- The clinic Google credential is fixed backend configuration (`GOOGLE_REFRESH_TOKEN` Edge secret for `GOOGLE_CALENDAR_ACCOUNT_EMAIL`) — there is no connection table. See [Google configuration](GOOGLE_CALENDAR.md).

Use `npm run db:types` after applying forward migrations (types are generated from the linked project with the pinned CLI; override the target with `SUPABASE_PROJECT_REF`). Do not reset a shared database or seed a clinical environment.

The generated types carry a few deliberate hand-corrections the
generator does not produce. Re-apply them after every regen and
expect `db:types:check` to show exactly this diff — anything beyond
it is real drift to investigate, not to commit blindly:
`file_cleanup_status` returns nullable `last_run_at`/`last_status`
(the sweep may never have run); `list_admin_activity` actor fields
are nullable; `create_visit`/`save_appointment_tx` optional args
accept `string | null`; and the `immutable_unaccent` entry is
hand-added (the generator omits the trigram helper function).

## Invitations and membership lifecycle (Pass II overhaul)

`public.clinic_invitations` is the durable record separating Auth identity,
invitation, access request, and membership:

- Token: 256-bit random, stored only as SHA-256 hash; plaintext exists only
  in the creation/regeneration response. One outstanding invitation per
  normalized email (partial unique index); regeneration rotates the hash
  on the same row, supersedes any other outstanding row for the email,
  refuses already-member emails, and preserves the original validity
  window. Expiry defaults to 72h (1h–7d configurable). Concurrent creates
  for one email serialize on a per-email advisory lock.
- `validate_invitation` is minimal-disclosure: only a valid (`ok`) token
  returns recipient/role/message/inviter details plus the bound `email`
  (used to prefill the locked invite form); expired, revoked, consumed
  and unknown tokens return just `valid`/`reason`/`expires_at`.
- A linked access request is locked and validated at invitation creation
  (exists, email match, not rejected) and locked again at acceptance, so
  a concurrent rejection cannot race membership provisioning.
- Status is derived, never stored: accepted (`accepted_at`) > revoked
  (`revoked_at`) > expired (`expires_at` past) > pending. There is no
  sent/delivered state: distribution is manual and unverifiable by design.
- `accept_clinic_invitation` is the only provisioning path: it requires an
  authenticated, email-confirmed user whose verified email matches the
  invitation, locks the invitation row, inserts the `staff` row with the
  invitation's role (client-sent roles are never accepted), consumes the
  invitation, links any access request, and writes audit events — all in
  one transaction. Concurrent double-accept loses on the row lock +
  accepted check.
- Roles invitable: `staff` (admin+), `admin` (super_admin only). Super
  Admin assignment stays exclusively in `change_staff`.
- `submit_access_request` v2 is password-free (optional `message`),
  service-role only; approval via
  `approve_access_request_with_invitation` issues an invitation instead of
  provisioning membership. Migration `20261214180250` (applied in the
  release window, last) dropped the legacy `authorize_staff` RPC
  entirely; no callers remain and invitation acceptance is the sole
  provisioning path.

Clinical text search (search refactor): `pg_trgm` + `unaccent`
expression indexes on visit diagnosis/chief complaint and treatment
type/description back the `search_clinical_text` SECURITY INVOKER RPC
(authenticated only), which the command palette debounces against.
Identifier (OP/phone) matching stays out of fuzzy paths by design.

## Schema relationships

```mermaid
erDiagram
  patients ||--o{ appointments : "booked for"
  patients ||--o{ visits : "has"
  patients ||--o{ treatments : "plans"
  patients ||--o{ patient_files : "attached"
  appointments ||--o| visits : "completed by (unique)"
  visits ||--o{ treatment_sessions : "performed in"
  treatments ||--o{ treatment_sessions : "tracked by"
  staff ||--o{ clinic_invitations : "created"
  access_requests ||--o{ clinic_invitations : "linked on approval"
  clinic_settings ||--|| clinic_settings : "singleton row"
```

`auth.users` (Supabase-owned) joins `staff` by primary key; `internal.audit_logs`
is append-only and reached by staff only through the `visit_amendments` view.
Composite foreign keys `(appointment_id, patient_id)` and
`(visit_id, patient_id)` make cross-patient associations unrepresentable.

## Clinical invariants and appointment state machine (Pass II WS3)

Enforcement points verified against the isolated local stack
(`supabase/tests/19_pass2_invariants.sql`, 22/22) and the live schema:

| Invariant | Enforced by | Concurrency |
| --- | --- | --- |
| Only active staff read/write clinical data | RLS via `internal.staff_role()` (requires active staff row + confirmed, unbanned Auth user); every mutation RPC re-checks | Deactivation applies to the next request regardless of cached frontend state |
| One visit per appointment | `visits_appointment_id_key` unique | Duplicate completion loses the race at the constraint |
| No overlapping scheduled appointments | `appointments_no_scheduled_overlap` exclusion constraint (`tstzrange`, scheduled only) | Serialized by the constraint under concurrency |
| Appointment belongs to its visit's patient | Composite FKs `(appointment_id, patient_id)`, `(visit_id, patient_id)`; `create_visit` rejects patient mismatch | Checked inside the transaction |
| OP numbers unique (case-insensitive, trimmed) | `lower(btrim(op_number))` unique index + `save_patient_tx` operation replay | Identical operation-id retry is idempotent |
| Stale edits cannot overwrite newer data | Revision/`updated_at` equality checks + row locks in `save_patient_tx`, `save_appointment_tx`, `transition_appointment_status` | Loser receives PT409 and must reload |
| Completed appointments are terminal | Trigger `enforce_appointment_invariants` + RPC status guards | — |
| Archived patients cannot be booked/visited | RPC active-patient checks + trigger archived checks | — |
| Clinic hours / working days / slot alignment | DB trigger `enforce_appointment_invariants` (migration `20261214163023`, applied) reads `clinic_settings`; frontend mirrors the same rules for UX | Enforced for direct RPC callers too |

Appointment transitions (permitted):

```
scheduled ──transition_appointment_status──▶ completed | no_show | cancelled
scheduled ──complete_appointment_with_visit──▶ completed (+ visit, atomic)
scheduled ──create_visit(linked)──▶ completed (+ visit, atomic, unless cancelled)
scheduled ──save_appointment_tx(edit)──▶ scheduled (reschedule; same patient only)
cancelled ──▶ scheduled        (trigger permits, but NO RPC path exposes it today:
                                  transition_appointment_status rejects 'scheduled' as a target)
no_show   ──▶ scheduled        (same — reinstatement is not currently reachable)
completed ──▶ (terminal; no outgoing transitions)
```

Notes and known permissive edges (accepted single-clinic model, recorded
in Pass II): `create_visit` does not reject linking a visit to a
`no_show` appointment (unique constraint still prevents duplicates);
`transition_appointment_status` can mark `completed` without a visit
(the complete-with-visit path is the documented clinical flow).
Changing clinic settings never rewrites historical appointments: hours
validation applies to inserts and time-changing updates of scheduled
appointments only.
