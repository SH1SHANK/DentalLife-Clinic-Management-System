# Release & Rollback Procedure

Every production release corresponds to exactly one Git commit. Dirty-tree
deployments are prohibited.

## Release steps

1. **Confirm source:** intended branch (`feat/post-phase-11-work`), intended
   commit, and a clean working tree (`git status` — no uncommitted changes;
   untracked scratch files removed or ignored).
2. **Confirm DB compatibility:** list migrations applied remotely
   (Supabase MCP `list_migrations`) vs `supabase/migrations/` locally. The
   frontend release must be compatible with the live schema; migrations are
   applied additively *before* the frontend deploy and are never rolled
   back by a frontend rollback. One prepared-but-unapplied migration ships
   with the release candidate — see the PR-14 coordination note below.
3. **Release gates:** `npm run lint`, `npm run typecheck`,
   `npm run arch:check`, `npm test`, then one fresh `npm run build`
   (includes PWA precache validation) and `npm audit --omit=dev`. CI
   (`.github/workflows/ci.yml`) runs the same gates plus Edge Function
   typecheck/unit tests and a secret-pattern guard on every push/PR.
   Never reuse a stale `dist/`.
4. **Backend deploy order (same release window, explicit authorization):**
   a. Apply migrations **except the retirement drop**, in filename order
      (currently three prepared files:
      `20261214161912_submit_access_request_service_role_only` — PR-14 —
      `20261214163023_clinic_hours_enforcement` — PR-15, and
      `20261214164409_clinic_invitations`). PR-14 must land together with
      its Edge Function (step b); the clinic-hours trigger is
      independently safe to apply before it. Apply via Supabase CLI
      (`supabase migration up`, linked) so the recorded version matches
      the filename, or via Supabase MCP and rename the local file to the
      returned version.
   b. Deploy Edge Functions from this commit
      (`scripts/deploy-edge-functions.sh`, requires explicit
      `SUPABASE_PROJECT_REF`), including the retired `manage-staff`
      (410). The PR-14 migration and the updated `submit-access-request`
      function must land together: the migration alone breaks public
      access requests (deployed function still uses the anon key); the
      function alone is safe. From this moment the still-live `2a615fcb`
      frontend's legacy approve/create actions return a clean 410
      ("use Team & Access invitations") instead of provisioning — an
      intentional, safe failure; no authorization bypass exists in the
      window because `authorize_staff` was always service-role-only and
      the only caller was that Edge path.
   c. **Auth dashboard configuration (required for invitation onboarding):**
      Authentication → Providers: enable "Allow new users to sign up"
      (membership remains invitation-gated; accounts alone grant nothing).
      Redirect URLs: add the production origin's `/invite/accept` (and
      keep `/reset-password`, `/overview`; `/create-account` is retired
      with the native-invite flow and must not be re-added).
      Invitation distribution is manual only (administrators share links
      from the app) — there is no email-provider secret to set, and no
      delivery status is tracked or claimed.
   d. Deploy the frontend (step 5).
   e. **Last, after the new frontend is live:** apply
      `20261214180250_retire_authorize_staff`. Dropping earlier would make
      the old frontend's approve action fail with an unmapped 500 (the
      still-deployed old Edge calling a missing RPC) instead of the
      step-b 410; dropping last means nothing can call the RPC any more:
      the new frontend never calls it, the deployed Edge returns 410
      before any RPC, and its execute grant was service_role-only.
      If step e must be deferred, the release is still safe — the RPC is
      unreachable; apply it in the next window.
5. **Deploy frontend (explicit authorization required):**
   `npx wrangler pages deploy dist --project-name
   dentallife-hospital-management-system --branch
   "feat/post-phase-11-work" --commit-dirty=false --commit-hash=<sha>`
6. **Inspect production** via Ardia on
   `https://dentallife-hospital-management-system.pages.dev`: deep links
   (`/today`, `/patients/:id`), palette search, New visit (independent),
   Resolve options, Record past visit dating, calendar booking. Also
   verify the enforced CSP produces no console violations on the
   production origin — including a patient-file preview (PDF iframe) and
   an upload (R2 presigned PUT) — and that a public access request still
   succeeds after the PR-14 change.
7. **Record:** deployment id/URL + commit SHA in the phase report; keep the
   previous deployment as the rollback target until the new release is
   accepted.

## Rollback

- Frontend: Cloudflare Pages dashboard → previous successful deployment →
  Rollback (or the rollback API). The previous deployment remains
  compatible because migrations are additive-only by policy.
- Database rollback is a separate, deliberate operation (see
  `docs/RECOVERY_RUNBOOK.md`); never assume a frontend rollback reverts
  schema or external side effects (Google Calendar invitations, files).
  Specific forward-recovery for the retirement drop: if a post-release
  rollback to `2a615fcb` is ever required, first recreate
  `authorize_staff` with a forward migration restored from
  `20261213181245_staff.sql` (its last definition; service-role grant
  only) and redeploy the pre-retirement `manage-staff` Edge from that
  commit — in that order — then roll the frontend back. Never roll the
  frontend back across the drop without restoring the RPC first.
- Edge Functions are versioned independently; redeploy from the matching
  commit's `supabase/functions/` if a function rollback is required.

## Current state (14 Dec 2026, production-readiness programme)

- Production: `2a615fcb` (13.4.1/13.5-era ad-hoc dirty upload).
- HEAD: production-readiness programme commits on top of 13.6.2, **not yet
  deployed** — awaiting explicit final release authorization.
- Applied remotely (additive; safe for the current production frontend):
  through `20261214154354_production_fk_indexes`.
- Prepared, not applied: `20261214161912_submit_access_request_service_role_only`
  (PR-14, with its coordinated Edge Function change — ship together per
  step 4), `20261214163023_clinic_hours_enforcement` (PR-15), and
  `20261214164409_clinic_invitations` (invitation-first onboarding, with
  the `clinic-invitations` + updated `submit-access-request` Edge
  Functions), and `20261214180250_retire_authorize_staff` (drops the
  legacy direct-provisioning RPC; the retired manage-staff actions
  return 410). All were verified on an isolated local stack (all four
  replayed cleanly; pgTAP 73/73 across suites 19–21 at HEAD); none is
  applied to the primary database.
- Pre-release DB gate: `supabase test db` (all pgTAP suites in
  `supabase/tests/`) must pass on the isolated stack after a fresh
  `supabase db reset`, before authorization.
