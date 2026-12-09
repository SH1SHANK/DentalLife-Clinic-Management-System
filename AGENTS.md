# AGENTS.md

- Supabase mock data: markers, FK-safe removal, and re-seeding live in `docs/MOCK_DATA.md`; the seed script is `supabase/seed/mock-data.sql`. Read the doc before inserting or deleting database rows.
- Edge functions, CORS contract, and deployment: `docs/EDGE_FUNCTIONS.md`; redeploy with `./scripts/deploy-edge-functions.sh`.
- Security audit, advisor exemptions, and approval gates: `docs/SECURITY_AUDIT.md`. Read it before changing RLS, grants, or deploying backend changes.
- Database schema and RLS: `docs/DATABASE.md`. Security posture: `docs/SECURITY.md`.

## Frontend structure and boundaries

- Feature-first: `src/app` (composition), `src/features/<feature>` (api/components/pages/model), `src/shared` (ui/lib/styles/config), `src/infrastructure` (Supabase client + generated types).
- Dependency rules: app may compose features (public `index.ts` or page files), shared, infrastructure; features may use their own code, other features' `index.ts`, shared, infrastructure; shared may only use shared; infrastructure may only use shared/infrastructure; UI components must not import Supabase clients; no cycles or unresolved imports.
- Run `npm run arch:check` before committing; CI enforces it. Full rules: `docs/ARCHITECTURE.md`.
- Mixed-domain interim owners: `features/auth/api/clinic-auth.ts` (auth + team + profile + Google Calendar), `features/patients/api/patient-record.ts` (patient save + file upload), `features/clinical-records/model/clinic.ts` (clinical vocabulary). Decompose only in the owning feature phase.
- Verified commands: `npm run lint && npm run arch:check && npm run typecheck && npm run build && npm run test:coverage`; Deno: `cd supabase/functions && deno task test`.
