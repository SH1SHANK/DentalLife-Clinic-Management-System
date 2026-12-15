# Troubleshooting

Symptom-first. Each entry: what you see → why → fix. For security incidents
(compromised accounts), follow [SECURITY.md](../SECURITY.md) recovery first,
then come back here.

## App loads but sign-in fails locally

- **Cause:** `.env.local` points at the wrong stack, or Auth signup/confirmation
  settings differ between environments.
- **Check:** `VITE_SUPABASE_URL` in `.env.local` vs `supabase status` API URL.
  Confirm the email in the local mailer (Studio → Inbucket) — local
  `supabase/config.jsonc` has confirmations off, production has them on;
  behaviour differs by design.
- **No Super Admin locally?** Migrations seed no users. Follow the bootstrap
  recipe in [local development](local-development.md).

## Invitation link says "isn't valid" after Google sign-in

- **Cause (fixed):** the token must survive the OAuth redirect. It is kept in
  sessionStorage **and** mirrored to localStorage, cleared on accept/terminal
  states. If you still hit this: paste the original link into the recovery
  field on that screen (it re-validates without consuming), or ask the admin
  to regenerate the link. Never paste tokens into chat/tickets.

## Tests refuse to run / loopback guard errors

- Tests fail **closed** by design: any resolved Supabase endpoint that is not
  loopback aborts the suite (`tests/guard/test-environment.ts`). Fix the
  endpoint (local stack), never the guard.

## `supabase test db` fails after schema changes

- Run `supabase db reset` first (suites are transactional but not re-runnable
  against polluted state), then check `supabase/tests/` numbering: suites
  `19_`–`22_` must stay green. New RPCs need pgTAP coverage in the matching
  suite before release.

## Type drift after migrations

- Regenerate types from the linked project after applying migrations there:
  `npm run db:types`, re-apply the hand-corrections in DATABASE.md if
  the diff reverted them, then expect `db:types:check` to show only
  that known diff.
  Hand-editing `database.types.ts` beyond the documented
  hand-corrections is not a substitute for regen (note any other
  hand edit in the commit), never as a substitute for regen.

## Build fails precache budget

- `validate-precache.mjs` enforces 3072 KiB. Find the offender in the build
  output (largest assets first), lazy-load it, or exclude provably
  online-only chunks via `globIgnores` in `vite.config.ts` (precedent:
  JSZip, zxcvbn dictionaries). **Never raise the budget to make it pass.**

## Service worker serves a stale/broken app (`ERR_FAILED`, MIME errors)

- Symptom: navigations fail or dynamic imports return HTML after a deploy.
  Check the SW state first (DevTools → Application → Service Workers):
  a waiting worker + prompt is normal — click **Reload** in the update
  prompt. Hard recovery for a wedged worker: unregister it and delete the
  `workbox-precache-*` cache, then reload. The navigation handler now falls
  back to network when the precache is missing; if you still see
  `ERR_FAILED`, capture the console and the SW state before clearing.

## CSP blocks a file preview or upload

- Previews use short-lived presigned R2 URLs; check the browser console for
  the blocked directive and compare against `public/_headers`. Fix the
  header deliberately (exact origins), never by weakening CSP wholesale.
  Uploads also need the exact frontend origin in `DENTALLIFE_APP_URL`
  (Edge secret) for CORS.

## Google Calendar invitations not arriving

- DentalLife owns the appointment record; Google is best-effort. Check:
  appointment invitation state in the record, Edge logs
  (`supabase logs --service edge`), and that `GOOGLE_REFRESH_TOKEN` is the
  current clinic grant. Rotation steps are in
  [Google Calendar](../GOOGLE_CALENDAR.md). A successful API call is not
  proof of delivery — confirm in the attendee's inbox.

## Architecture check failures

- `npm run arch:check` prints the offending import. Usual causes: importing
  another feature's internals instead of its `index.ts`, or importing
  Supabase outside `api/` layers. Fix the import; do not edit the checker
  to bless the violation. Backend rules: `node scripts/check-backend-arch.mjs`.

## Production incident (suspected compromise)

1. Deactivate the account first (Team & Access → deactivate, or the
   break-glass steps in [SECURITY.md](../SECURITY.md) if the Super Admin
   account itself is affected).
2. Revoke sessions (Profile → Security & Devices → Sign out everywhere,
   or dashboard ban).
3. Rotate exposed secrets in Supabase project settings; redeploy affected
   Edge Functions.
4. Review `internal.audit_logs` via the dashboard SQL editor.
