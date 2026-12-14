# Phase 12.3 Report — Patient record view & password-at-request access

Two reported defects fixed and deployed:

## 1. Patient info / past-history page

`/patients/:id` was the edit form — every "View patient" link landed in a
form with no history view. Now:

- `/patients/:id` is a read-oriented **patient record** (`PatientRecordPage`,
  `patients.view` capability): identity header (OP, age/DOB, sex, blood
  group, phone, registered date), medical-alerts banner, **Appointments**
  history, **Visits** with finalized/amended badges and full amendment
  history (reason, previous complaint/diagnosis), **Treatments** with
  tooth numbers and session dates, patient-details rail, and
  **Photos & documents** (signed previews, read-only).
- Actions: Book appointment (prefilled dialog), Archive/Restore
  (revision-checked `set_patient_archived_tx`), Edit record.
- The form moved to `/patients/:id/edit` (`patients.manage`); all existing
  links (dashboard, list, palette, appointment details) now land on the
  record automatically, and post-save navigation from the form returns to
  the record.

Data additions: full visit records + patient-level amendments
(clinical-records), appointments-by-patient (appointments) — read-only
queries under existing RLS, no schema change.

## 2. Access requests now set a password

The public request form collected only name/email/designation, so approval
depended on an invite email actually arriving and being accepted — on the
free tier that left accepted applicants unable to sign in. Now:

- The form collects **Password + Confirm password** (min 8, matching the
  existing setup schema).
- New public Edge Function `submit-access-request` (JWT-exempt, the only
  one): runs the existing quota-checked `submit_access_request` RPC first
  (rate limit, dedupe, non-enumeration preserved), then creates the Auth
  account with `email_confirm: true` and links it
  (`access_requests.approved_user_id`). Responses stay generic; existing
  accounts are never modified.
- Approval is then the old one-click path: `authorize_staff` finds the
  confirmed account by email and creates the staff row. Applicants can
  sign in immediately after requesting (they see the pending-approval
  screen) and are simply staff once approved — no email delivery involved.
- Direct admin-created staff invites still use the Auth invitation email
  (unchanged); only the public request path needed this fix.

## Verification (actual)

- API: submitted a test request → 200 ok; test user signed in immediately;
  `current_staff_access` returned `access_request_status: "pending"`;
  test request + auth user deleted afterwards (verified counts).
- Ardia (localhost + fresh Pages deployment URL): record page renders all
  sections with Edit link; request form shows password fields with
  guidance copy. Existing tabs on the production origin pick up the new
  service-worker precache on next navigation (standard PWA update).
- `typecheck` + `arch:check` pass. Edge function and frontend deployed
  (Pages production branch `feat/post-phase-11-work`).

## Counts / contracts

- Tables unchanged: **9**. Edge Functions: **4** (submit-access-request
  added back as the single public endpoint). No schema migration.
- Test mocks updated to the new contracts (not run per phase rules).

## UI redesign (follow-up, same phase)

The record page was then significantly redesigned (presentation only):
identity masthead, medical-alert banner, ranked-figures glance strip
(next appointment / last visit / treatments / files), highlighted
next-appointment band, visit timeline with amendment callouts, treatment
rows with tooth chips and session history, sticky details rail with
click-to-call/email actions, and icon empty states. Verified in Ardia
with both a history-rich patient (visit timeline, treatment) and an
empty-history patient (empty states + next-appointment band); deployed
to Pages production and re-verified on the production origin.

## Follow-up UI fixes (upload modal + dashboard density)

- **UploadChoiceDialog clipping fixed:** side-by-side buttons in the
  narrow dialog clipped the "Upload from device" label. Actions are now
  stacked full-width (primary upload first), with supported-type guidance
  in the description (`a522ab3`).
- **Dashboard density:** the lower half was empty whitespace under today's
  schedule. Added a next-appointment hero band, an Invitation column and
  completion footer in today's schedule, a "Needs attention" section for
  failed invitations (derived from today + week rows, with retry links),
  richer upcoming rail items (reason included), and a full-width
  **Week ahead** strip (7 day cells fed by a new scheduled-appointments
  query). Verified in Ardia locally and on production; deployed.

## Commit

Implementation: `cf9cd5f`; UI redesign: `17f03db`; modal/dashboard polish:
`a522ab3` on `feat/post-phase-11-work`. Deployed to Cloudflare Pages production; not merged.
