# DentalLife Clinic Management System

Internal single-clinic practice management application for DentalLife (React 19, Vite, TypeScript, Tailwind/shadcn + custom shell UI, Supabase Auth, PostgreSQL RLS, and Supabase Edge Functions).

## Architecture & Security

- **Authentication & RBAC**: Single-clinic (`DentalLife Clinic`) three-role hierarchy (`super_admin`, `admin`, and `staff`). `auth.users` owns identity and verified email, `public.users` owns profile metadata, and `public.clinic_members` is the single authoritative source for role and activation status. See [docs/SECURITY.md](docs/SECURITY.md).
- **Database & Migrations**: PostgreSQL schema, `internal` non-exposed schema, RLS policies, column-level grants, audit logging, and pgTAP tests live in `supabase/`. Generated types live in `src/types/database.ts`. See [docs/DATABASE.md](docs/DATABASE.md).
- **Google Calendar Sync**: Outbox-backed appointment synchronization with worker lease fencing and OAuth 2.0 setup are documented in [docs/GOOGLE_CALENDAR.md](docs/GOOGLE_CALENDAR.md).
- **Edge Functions**: CORS, structured redacted logging, and deployment are documented in [docs/EDGE_FUNCTIONS.md](docs/EDGE_FUNCTIONS.md).

## Local Development

```bash
npm install
npm run dev
```

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env.local` (see `.env.example`). Never expose `SUPABASE_SERVICE_ROLE_KEY` or Google OAuth secrets in frontend environment variables.

## Verification

```bash
npm run lint
npx tsc -b
npm run build
node --test tests/*.test.ts
cd supabase/functions && deno check _shared/*.ts && deno task test
supabase test db   # requires Docker
```
