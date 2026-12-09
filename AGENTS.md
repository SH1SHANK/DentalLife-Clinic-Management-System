# AGENTS.md

- Supabase mock data: markers, FK-safe removal, and re-seeding live in `docs/MOCK_DATA.md`; the seed script is `supabase/seed/mock-data.sql`. Read the doc before inserting or deleting database rows.
- Edge functions, CORS contract, and deployment: `docs/EDGE_FUNCTIONS.md`; redeploy with `./scripts/deploy-edge-functions.sh`.
- Security audit, advisor exemptions, and approval gates: `docs/SECURITY_AUDIT.md`. Read it before changing RLS, grants, or deploying backend changes.
- Database schema and RLS: `docs/DATABASE.md`. Security posture: `docs/SECURITY.md`.
