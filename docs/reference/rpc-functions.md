# RPC reference

Application-facing PostgreSQL functions. All run `SECURITY DEFINER`
unless noted; every mutation re-checks the caller's active staff role
(`internal.staff_role()`) inside the transaction. Errors use SQLSTATEs:
`PT400` validation, `PT404` not found, `PT409` conflict (stale revision /
state), `42501` insufficient privilege. Full signatures are generated in
`src/infrastructure/supabase/database.types.ts` — this page is the
intent layer above them.

## Identity, membership, team

| RPC | Caller | Purpose |
| --- | --- | --- |
| `current_staff_access()` | frontend (auth) | Resolves identity → membership/role/status for session state |
| `validate_invitation(p_token)` | anon + authenticated | Preview for a token; `ok` returns recipient/role/message/inviter/email/expiry, non-ok returns only reason + expiry |
| `accept_clinic_invitation(p_token)` | authenticated | **Sole provisioning path.** Locks invitation + linked request, verifies confirmed-email match, inserts `staff` with the invitation's role, consumes token, links request, audits — one transaction |
| `create_clinic_invitation(...)` | authenticated (admin+; admin role needs super-admin) | Creates invitation; revokes any outstanding for the email; linked request locked + validated (exists/email/not-rejected) |
| `regenerate_clinic_invitation(p_invitation_id)` | authenticated (admin+) | Rotates token on same row; preserves validity window; supersedes other outstanding rows; refuses member emails |
| `revoke_clinic_invitation(p_invitation_id)` | authenticated (admin+) | Revokes an outstanding invitation |
| `approve_access_request_with_invitation(...)` | authenticated (admin+) | Approves a request by issuing its invitation (never provisions directly) |
| `reject_access_request(p_request_id)` | authenticated (admin+) | Declines a pending request |
| `change_staff(p_target, p_action)` | authenticated (role-gated per action) | Promote/demote/activate/deactivate. Refuses `super_admin` targets and self-targets; deactivation bans the Auth user |
| `list_admin_activity(p_limit)` | authenticated (admin+) | Administrative audit feed for Team & Access › Activity |
| `submit_access_request(...)` | **service_role only** (via Edge) | Password-free request intake; global quota under advisory lock; non-enumerating outcome |

## Clinical writes (transactional, revision-checked)

| RPC | Purpose |
| --- | --- |
| `save_patient_tx(p_patient, p_treatments, p_operation_id, p_expected_revision)` | Patient + treatments in one transaction; idempotent operation replay; stale revision → PT409 with current row |
| `set_patient_archived_tx(...)` | Archive/unarchive a patient (admin-gated where required) |
| `save_appointment_tx(...)` | Create/edit/reschedule with overlap exclusion + clinic-hours trigger; revision-checked |
| `transition_appointment_status(...)` | scheduled → completed/no_show/cancelled only (rejects `scheduled` as target — cancelled/no_show reinstatement is trigger-permitted but has no RPC path today); `completed` is terminal |
| `complete_appointment_with_visit(...)` | Atomically completes an appointment and creates its visit |
| `create_visit(...)` | Walk-in or linked visit creation; one visit per appointment (unique), composite patient FKs |
| `amend_visit(...)` | Append-only amendment: previous content, actor, time, reason retained in audit |
| `update_clinic_settings(...)` | Singleton clinic settings write (admin/super-admin), audited before/after |

## Files, search, integrations (Edge-driven)

| RPC | Caller | Purpose |
| --- | --- | --- |
| `patient_file_action(...)` | Edge (`patient-files-r2`, service role) | Reserve/confirm/archive/delete file lifecycle transitions |
| `begin_google_invitation(...)` | Edge (`google-calendar`, service role) | Conditional claim of the invitation-send step on an appointment |
| `search_clinical_text(p_query)` | authenticated (**invoker**) | pg_trgm similarity over visit diagnoses/complaints + treatment type/description; RLS applies; min 3 chars, top 8 |

## Notes

- Direct table writes for clinical entities are revoked; the Data API is
  for reads plus column-limited `staff` self-service updates.
- `submit_access_request` is intentionally the only service-role RPC in
  the public path, and the Edge endpoint that calls it is the only
  `verify_jwt: false` function.
- Retired: `authorize_staff` (dropped in the release window; see
  [decisions/0002](../decisions/0002-invitation-first-membership.md)).
  The `manage-staff` Edge actions that called it were retired to 410
  and then undeployed.
