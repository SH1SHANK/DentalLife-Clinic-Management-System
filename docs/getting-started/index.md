# Getting started

DentalLife is a single-clinic practice system: patient records, visits,
treatments, appointments, clinical files, and team access for one dental
practice. Start here, then follow the path for your task.

## Paths

- **Run it locally** — [Local development](local-development.md): toolchain,
  local Supabase stack, first-admin bootstrap, daily commands.
- **Configure it** — [Environment variables](environment.md): every variable,
  where it lives, and which are secrets.
- **Understand the product** — [Product brief](product.md): who uses it, what
  it deliberately does not do, and the principles behind the build.
- **Something is broken** — [Troubleshooting](troubleshooting.md): symptom-first
  fixes for the failures developers actually hit.

## The short version

```bash
npm ci
cp .env.example .env.local   # set VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY
supabase start               # local stack (Docker): Auth, Postgres, mailer
npm run dev                  # http://localhost:5173
npm run verify               # the full local gate (mirrors CI)
```

Two rules protect clinical data while you learn:

1. **Never develop or test against the production database.** The linked
   Supabase project *is* production. Local work happens on the local stack;
   schema changes go through migrations and the
   [release procedure](../RELEASE_PROCEDURE.md).
2. **Tests fail closed.** Every test runner refuses non-loopback Supabase
   endpoints before collecting a single test (see
   [Testing](../development/testing.md)).

## Where things live

| Question | Answer |
| --- | --- |
| How is the app put together? | [Architecture](../ARCHITECTURE.md) |
| What does the schema look like? | [Database](../DATABASE.md) |
| Who may do what? | [Security model](../SECURITY.md) · [Permissions](../reference/permissions.md) |
| How do I change the schema? | [Migrations](../development/migrations.md) |
| How do I add a feature? | [Adding a feature](../development/adding-a-feature.md) |
| How are releases shipped? | [Release procedure](../RELEASE_PROCEDURE.md) |
| Why was it built this way? | [Decisions](../decisions/index.md) |
