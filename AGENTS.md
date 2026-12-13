# AGENTS.md

## 1. Non-negotiable execution rules

- **No automated tests.**
- **No manual test scripts.**
- **No synthetic fixtures.**
- **No synthetic benchmarks.**
- **No routine static analysis.**
- **No repetitive release builds.**
- **No unrelated audits.**
- **No unnecessary architectural refactoring.**
- **Use Ardia Browser exclusively for visual inspection after completing coherent functionality.**
- **Use Context7 for current dependency documentation.**
- **Use Supabase MCP for necessary backend inspection and authorized development changes.**
- **Freely adopt maintained dependencies.**
- **Preserve production infrastructure.**

## Repository references

- Supabase mock data: markers, FK-safe removal, and re-seeding live in `docs/MOCK_DATA.md`; the seed script is `supabase/seed/mock-data.sql`. Read the doc before inserting or deleting database rows.
- Edge functions, CORS contract, and deployment: `docs/EDGE_FUNCTIONS.md`; redeploy with `./scripts/deploy-edge-functions.sh`.
- Security audit, advisor exemptions, and approval gates: `docs/SECURITY_AUDIT.md`. Read it before changing RLS, grants, or deploying backend changes.
- Database schema and RLS: `docs/DATABASE.md`. Security posture: `docs/SECURITY.md`.

## Frontend structure and boundaries

- Feature-first: `src/app` (composition), `src/features/<feature>` (api/components/pages/model), `src/shared` (ui/lib/styles/config), `src/infrastructure` (Supabase client + generated types).
- Dependency rules: app may compose features (public `index.ts` or page files) and shared modules. Features may use their own code, other features' `index.ts` and shared modules. Only infrastructure and feature APIs may import the Supabase client or SDK. No cycles or unresolved imports.
- Run `npm run arch:check` before committing; CI enforces it. Full rules: `docs/ARCHITECTURE.md`.
- Auth lifecycle belongs to `features/auth/providers/AuthProvider.tsx`. Use `useAuth` and its capability checks for workspace authorization. Keep routes in `src/app/router.tsx`. Team, profile and settings own their domain APIs.
- Domain ownership: patients own identity, demographics, search and lifecycle; clinical records own visits, finalization and amendments; treatments own plans, sessions and status transitions; patient files own metadata, upload, finalization and deletion. Cross-feature calls use the owning feature's `index.ts`; do not reintroduce mixed-domain services.
- Run Playwright authorization tests against a disposable local Supabase stack. The suite creates synthetic accounts across all three roles and uses the canonical mock dataset for visual regression.
- Verified commands: `npm run lint && npm run arch:check && npm run typecheck && npm run build && npm run test:coverage`; Deno: `cd supabase/functions && deno task test`.
