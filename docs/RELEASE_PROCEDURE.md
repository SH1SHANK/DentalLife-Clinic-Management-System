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
   back by a frontend rollback.
3. **Release gates:** `npm run typecheck`, `npm run arch:check`, then one
   fresh `npm run build` (includes PWA precache validation). CI (`.github/
   workflows/ci.yml`) runs the same gates on every push/PR. Never reuse a
   stale `dist/`.
4. **Deploy (explicit authorization required):**
   `npx wrangler pages deploy dist --project-name
   dentallife-hospital-management-system --branch
   "feat/post-phase-11-work" --commit-dirty=false --commit-hash=<sha>`
5. **Inspect production** via Ardia on
   `https://dentallife-hospital-management-system.pages.dev`: deep links
   (`/today`, `/patients/:id`), palette search, New visit (independent),
   Resolve options, Record past visit dating, calendar booking.
6. **Record:** deployment id/URL + commit SHA in the phase report; keep the
   previous deployment as the rollback target until the new release is
   accepted.

## Rollback

- Frontend: Cloudflare Pages dashboard → previous successful deployment →
  Rollback (or the rollback API). The previous deployment remains
  compatible because migrations are additive-only by policy.
- Database rollback is a separate, deliberate operation (see
  `docs/RECOVERY_RUNBOOK.md`); never assume a frontend rollback reverts
  schema or external side effects (Google Calendar invitations, files).
- Edge Functions are versioned independently; redeploy from the matching
  commit's `supabase/functions/` if a function rollback is required.

## Current state (14 Dec 2026)

- Production: `2a615fcb` (13.4.1/13.5-era ad-hoc dirty upload).
- HEAD: includes 13.6–13.6.2 work, **not yet deployed** — awaiting explicit
  authorization. `create_visit` and the 13.6.2 hardening migrations are
  already applied to the primary database (additive; safe for the current
  production frontend).
