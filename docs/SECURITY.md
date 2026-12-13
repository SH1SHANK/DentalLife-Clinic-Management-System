# DentalLife Security Model

## Authentication and authorization

- Supabase Auth verifies identity. `staff.id` is the Auth UUID. No email address or editable token claim confers a role. Public signup stays off; allow only the application’s `/create-account`, `/reset-password` and `/overview` redirect URLs.
- RLS calls `internal.staff_role()` and column grants restrict self-service writes. Deactivate accounts instead of deleting identities referenced by clinical history. Staff cannot grant themselves access or edit their role or status.
- The team directory and requests are administrator-only. Invitations run through authenticated Auth administration; role and status changes recheck caller and target in PostgreSQL. Only super-admin can manage admins. The public request form has a [global quota and non-enumerating response](ACCESS_REQUEST_DECISION.md).
- Never expose `internal` through PostgREST. Keep audit records and encrypted OAuth material off ordinary Data API routes. The authorized amendment view exposes only clinical revisions.
- Do not log request bodies, patient identifiers, access tokens, credentials or signed links. Platform errors are not clinical audit records.

## Test environment isolation

Automated tests fail closed against production Supabase endpoints.

- `tests/guard/test-environment.ts` is the single policy. A Supabase URL must be an `http`/`https` loopback endpoint; any environment value naming a hosted `*.supabase.co` or `*.supabase.com` project is refused, and any Supabase-named variable must point at loopback.
- `vitest.config.ts`, `playwright.config.ts` and `tests/e2e/local-supabase.ts` apply it before a test is collected or a browser server starts. `tests/setup.ts` additionally wraps `fetch` and `XMLHttpRequest` so any non-loopback request throws, and re-wraps a stubbed transport.
- The browser suite builds through `vite.test.config.ts` into `.playwright-build` and reads environment files only from `tests/e2e/env`, so a concurrent regular build can neither overwrite its assets nor leak a production endpoint into its bundle. The regular build refuses to write into the test directory, and the test build refuses to write anywhere else.
- `scripts/lib/local-supabase.sh` refuses a hosted project and any non-loopback API or database host. Playwright fixture cleanup runs through the container the suite resolved rather than through a CLI call that `SUPABASE_DB_URL` can redirect.
- Regression coverage lives in `tests/integration/test-environment-guard.test.ts`.

## Private files and external access

[File operations](EDGE_FUNCTIONS.md) authorize each access before signing. Links are temporary bearer capabilities: deactivation prevents fresh links but does not invalidate an already issued URL before expiry. Do not share links or persist previews. Staging expiry must never target permanent files.

[Calendar invitations](GOOGLE_CALENDAR.md) omit clinical details. The unauthenticated OAuth redirect requires a single-use, expiring state linked to an administrator. A successful API call is not proof of email delivery.
