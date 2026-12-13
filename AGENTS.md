# DentalLife

- Work on the existing branch. Keep the application single-clinic. Supabase Auth identifies the user and staff determines access.
- There is no separate production/dev database split: the linked Supabase project is the primary database. Apply migrations and backend changes directly as instructed in session; deploy the frontend to Cloudflare Pages when instructed. Do not block work behind production-approval gates unless the operator says otherwise in the current session.
- Use Supabase MCP (`supabase-alt`) / Supabase CLI for schema inspection and migrations. Check the project reference and live migration history first. Preserve identities, clinical data and audit history. Never print keys, tokens, signed URLs or clinical payloads. Credentials live only in backend secrets — never hardcode tokens in code or config, and never commit them.
- Use Cloudflare MCP (`cloudflare-alt`) for R2 configuration and Context7 for current dependency documentation. Keep credentials in backend secrets; frontend config carries only public keys.
- Keep routes in src/app, domain logic in src/features and reusable UI in src/shared. Only infrastructure and feature APIs import Supabase. Use feature public exports across domains.
- Use Ardia Browser exclusively for visual inspection. Do not add or run automated tests, scripted checks of user workflows, fixtures or benchmarks. Avoid routine analysis and repeated builds. Run npm run arch:check before committing.
- Keep migrations, generated types, frontend and Edge Function contracts aligned. Report unverified integrations accurately.
