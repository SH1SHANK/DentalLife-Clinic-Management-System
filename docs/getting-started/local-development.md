# Local development

## Prerequisites

| Tool | Version | Source of truth |
| --- | --- | --- |
| Node.js | 26.14.x (engines `>=26.14.0 <27`) | `.nvmrc` / `.node-version` / `package.json` |
| npm | 11.x (`>=11.21.3 <12`) | `package.json` engines |
| Docker | current | required by the local Supabase stack |
| Supabase CLI | 3.6.x (deploy script default) | `scripts/deploy-edge-functions.sh` | `npx supabase@3.6.0 …` or a local install |
| Deno | 2.9.8 | `.tool-versions`, CI setup |

## First run

```bash
npm ci
cp .env.example .env.local
supabase start          # migrations + Auth + mailer on loopback ports
npm run dev             # http://localhost:5173
```

Point `.env.local` at the **local** stack (`supabase status` prints the
API URL and anon key). The committed `.env.local` on a maintainer machine
may point at production for preview purposes — check the URL before you
sign in with anything resembling real data, and prefer a separate
`.env.local` per purpose.

## Creating the first local administrator

Local migrations seed no users. Bootstrap one explicitly (local stack only):

1. Open the app, go to sign-in, and create an account with
   **Request access** — or simpler, sign up directly through the local
   Auth API so you land signed-in:
   `curl -X POST http://127.0.0.1:<api-port>/auth/v1/signup` with the anon
   key and your chosen email/password (self-service signup is enabled
   locally; confirm the address via the local mailer UI at the Studio
   URL's Inbucket/mailpit page if confirmation is on).
2. Insert the membership row as the stack's SQL identity:

   ```sql
   insert into public.staff (id, email, full_name, role, status)
   values ('<auth-user-uuid>', '<your-email>', 'Local Admin', 'super_admin', 'active');
   ```

   Exactly one `super_admin` may exist (unique index), which is what
   makes this safe to reason about locally.
3. Reload the app: you are now a signed-in Super Admin on your own stack.

To exercise invitations locally, create the second user the same way (or
via the Team & Access UI once you are Super Admin) and accept the
invitation link in a private window.

## Daily workflow

```bash
npm run dev             # Vite dev server
npm run typecheck       # strict TS across app + tests + configs
npm run lint            # oxlint (0 errors required; warnings classified in conventions doc)
npm run arch:check      # frontend module boundaries (also: backend check in CI)
npm test                # Vitest: unit + component + integration (MSW-mocked)
supabase test db        # pgTAP database suites (Docker stack required)
npm run db:types        # regenerate DB types after migration changes (linked project)
npm run verify          # everything above + build + npm audit (the CI gate)
```

Edge Functions: edit in `supabase/functions/`, type-check with
`cd supabase/functions && deno check <files>`, test with `deno task test`,
and run locally via the stack (`supabase functions serve`). Local Edge
variables live in gitignored `supabase/functions/.env` — copy
`supabase/functions/.env.example` and fill values for the local stack
never production secrets.

## Environments at a glance

| Environment | Database | Use for |
| --- | --- | --- |
| Local stack (`supabase start`) | Docker Postgres on loopback | Daily development, migrations, pgTAP |
| Isolated test stack (`SUPABASE_STACK=<name>`) | Named local stack | Auth/RLS/browser suites that need clean state |
| Production (linked project) | `ivuxbezewdyteqzeizvx` | Deployed app only. Schema/data changes via migrations + release procedure — never ad-hoc edits with clinical data |

There is no separate production/dev database split: the linked project is
primary. That is exactly why local work stays on the local stack.
