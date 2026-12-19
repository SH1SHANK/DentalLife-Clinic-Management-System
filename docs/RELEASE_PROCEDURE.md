# Release & Rollback Procedure

Every production release corresponds to exactly one Git commit. Dirty-tree
deployments are prohibited.

## Release steps

1. **Confirm source:** intended branch (`main`), intended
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
      `SUPABASE_PROJECT_REF`). (Historical: this step originally also
      deployed the retired `manage-staff` 410 stub; the function has
      since been undeployed — see Current state.) The PR-14 migration and the updated `submit-access-request`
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
      the new frontend never calls it, the then-deployed Edge returned
      410 before any RPC, and its execute grant was service_role-only.
      If step e must be deferred, the release is still safe — the RPC is
      unreachable; apply it in the next window.
5. **Deploy frontend (explicit authorization required):** build
   with source maps, upload them to PostHog (chunk IDs injected,
   maps deleted — never deployed), then deploy:
   `npx vite build --sourcemap && hog error-tracking process dist/assets --delete-after --release-version $(git rev-parse --short HEAD) && node scripts/validate-precache.mjs && npx wrangler pages deploy dist --project-name
   dentallife-hospital-management-system --branch
   "main" --commit-dirty=false --commit-hash=<sha>`
   The release version must be the same short git SHA stamped into
   the bundle as the build id, so stacks resolve to this release.
   Edge Functions deploy via `scripts/deploy-edge-functions.sh`
   (all six, incl. `posthog-tunnel` and `support-notify`); the
   script sets `POSTHOG_RELEASE=<short-sha>` itself and reads it
   back. Ensure `POSTHOG_PROJECT_TOKEN` is set in the same window.

   **CI alternative (manual):** `.github/workflows/release.yml` —
   Actions → Release → Run workflow on `main`, tick
   `confirm_production` (+ frontend/edge as needed). It reuses the
   exact steps above (gates → sourcemap/Hog sourcemap upload →
   Wrangler; Edge via the deploy script). One-time prerequisites:
   secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`,
   `SUPABASE_ACCESS_TOKEN`, and `hog ci setup --preset
   environment=production --scope error_tracking:write` (admin
   approval) so CI hog uses its OIDC token. Tagging stays manual:
   tag the deployed commit after the run, per the steps below.
6. **Inspect production** via Ardia on
   `https://dentallife-hospital-management-system.pages.dev`: deep links
   (`/today`, `/patients/:id`), palette search, New visit (independent),
   Resolve options, Record past visit dating, calendar booking, and the
   onboarding route (`/welcome` loads for an eligible user; an existing
   user with a `done` marker is not redirected back into the tour). Also
   verify the enforced CSP produces no console violations on the
   production origin — including a patient-file preview (PDF iframe) and
   an upload (R2 presigned PUT) — and that a public access request still
   succeeds after the PR-14 change.
   Before tagging: review the flag registry in
   [POSTHOG.md](POSTHOG.md) — archive stale flags and confirm
   every live flag's default matches the intended release state.
7. **Record:** deployment id/URL + commit SHA in the phase report; keep the
   previous deployment as the rollback target until the new release is
   accepted.

## Maintenance mode (developer trigger)

Hold all users at the maintenance page by building with
`VITE_MAINTENANCE_MODE=true` (optionally
`VITE_MAINTENANCE_MESSAGE="…"`), then redeploy. Unset both and
redeploy to reopen. Per-device preview/bypass:
`?maintenance=on|off|default` (stored on that device only).
See [features/maintenance.md](features/maintenance.md).

## Rollback

- Frontend: Cloudflare Pages dashboard → previous successful deployment →
  Rollback (or the rollback API). The previous deployment remains
  compatible because migrations are additive-only by policy.
- Database rollback is a separate, deliberate operation (see
  `docs/SECURITY.md` Super Admin recovery for account-level recovery);
  never assume a frontend rollback reverts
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

## Current state (15 Dec 2026, production release executed)

- Production frontend: deployed in the coordinated release window
  (first `96fb1c5e` from `24a8e3f`, followed by fix deployments for
  the invite-email prefill, SW navigation fallback, OAuth token
  recovery, experience polish, and zxcvbn password estimation; the
  Pages deployment list is authoritative for the active id).
  Previous deployment `2a615fcb` retained as rollback target, subject
  to the forward-recovery note in Rollback for the RPC drop.
- Applied remotely: through `20261215182905` (support-request
  grants) — earlier entries include PR-14 (`161912`), clinic hours
  (`163023`), invitations (`164409`), retirement drop (`180250`,
  applied last per step 4e; `authorize_staff` verified absent),
  validate-email refinement, and the three support-request
  migrations (`20261215175644`, `20261215182658`, `20261215182905`).
  Data preserved (verified by counts); pgTAP 79/79 at last run.
- Edge Functions deployed: six live functions via
  `scripts/deploy-edge-functions.sh` (clinic-invitations,
  google-calendar, patient-files-r2, submit-access-request,
  posthog-tunnel, support-notify — the latter three
  `--no-verify-jwt`); manage-staff undeployed 2026-12-15 (410 stub
  live-verified, then deleted; `functions list` shows six).
- Auth configuration applied over the Management API: signup enabled,
  email confirmation ON (`mailer_autoconfirm=false`, was true),
  redirect allowlist += `/invite/accept`, `/reset-password`,
  password minimum 8. Google + passkey (RP = production domain)
  were already enabled and verified live with the owner.
- **Custom backup infrastructure: REMOVED FROM PROJECT SCOPE —
  OWNER DIRECTIVE (15 Dec 2026).** The application-managed backup
  system (dedicated R2 bucket, workflows, wizard, restore tooling)
  was removed entirely; the bucket was verified empty and deleted,
  and no backup secrets ever existed in GitHub. DentalLife therefore
  maintains no separate application-managed backup system. What
  remains is whatever Supabase-managed protection the current plan
  provides for the database, unchanged by this cleanup; clinical
  files in Cloudflare R2 are **not** covered by database backups, and
  independent restoration has not been demonstrated. It is not a
  release gate for this cleanup.
- Pre-release DB gate for future releases: `supabase test db` (all
  pgTAP suites) must pass on the isolated stack after a fresh
  `supabase db reset`.
