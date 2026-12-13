# DentalLife

- Work on the existing branch. Keep the application single-clinic. Supabase Auth identifies the user and staff determines access.
- Use Supabase MCP for remote schema inspection and authorized migrations. Check the project reference and live migration history first. Preserve identities, clinical data and audit history. Never print keys, tokens, signed URLs or clinical payloads.
- Use Cloudflare MCP for R2 configuration and Context7 for current dependency documentation. Keep credentials in backend secrets.
- Keep routes in src/app, domain logic in src/features and reusable UI in src/shared. Only infrastructure and feature APIs import Supabase. Use feature public exports across domains.
- Use Ardia Browser exclusively for visual inspection. Do not add or run automated tests, scripted checks of user workflows, fixtures or benchmarks. Avoid routine analysis and repeated builds. Run npm run arch:check before committing.
- Keep migrations, generated types, frontend and Edge Function contracts aligned. Report unverified integrations accurately. Merge and release only when requested.
