# DentalLife Clinic Management System

Internal clinic management application for DentalLife (React 19, Vite, TypeScript, Shadcn UI, Supabase Auth, PostgreSQL RLS, and Supabase Edge Functions).

## Architecture & Security

- **Authentication & RBAC**: Three-role hierarchy (`super_admin`, `admin`, and `staff`) backed by `public.users`, `public.clinic_members`, and `public.access_requests`. Public sign-ups are disabled; staff submit access requests on `/request-access`, complete setup via `/create-account`, and manage their profile on `/profile`. Only the single Super Admin (`cloud.dentallife@gmail.com`) can promote/demote or deactivate Admins. See [docs/SECURITY.md](docs/SECURITY.md).
- **Database & Migrations**: PostgreSQL schema, RLS policies, and pgTAP tests live in `supabase/`. See [docs/DATABASE.md](docs/DATABASE.md).
- **Google Calendar Sync**: Outbox-backed appointment synchronization and OAuth 2.0 setup are documented in [docs/GOOGLE_CALENDAR.md](docs/GOOGLE_CALENDAR.md).

## Local Development

```bash
npm install
npm run dev
```

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env.local` (see `.env.example`). Never expose `SUPABASE_SERVICE_ROLE_KEY` or Google OAuth secrets in frontend environment variables.

## Verification

```bash
npm run build
npm run lint
deno test --allow-env supabase/functions/_shared/
supabase test db   # requires Docker
```
