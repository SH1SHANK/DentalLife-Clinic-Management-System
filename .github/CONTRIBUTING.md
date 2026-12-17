# Contributing

Canonical repository: `dentallife/clinic-management-system`
(`main` is the production branch).

- Work on short-lived branches from `main`; never rewrite applied
  migrations or published history, and never force-push.
- Run the repository gates before committing:
  `npm run verify` and `npm run arch:check` (CI runs the same checks
  as parallel jobs).
- Never commit secrets, tokens, or clinical/patient data. Telemetry
  privacy rules (PostHog) are documented in `docs/POSTHOG.md` —
  clinical data, patient identifiers, and URL query strings must
  never leave the application.
- Releases follow `docs/RELEASE_PROCEDURE.md` exactly (source maps,
  release stamping, deployment order).
- Keep migrations, generated types, frontend, and Edge Function
  contracts aligned; report unverified integrations accurately.
