# Testing

DentalLife tests at four levels, all fail-closed against non-loopback
endpoints (`tests/guard/test-environment.ts`):

| Level | Command | What it covers |
| --- | --- | --- |
| Unit (pure logic) | `npm run test:unit` | lib modules, API adapters, search engine golden set |
| Component | `npm run test:component` | UI primitives/composites, forms, shell interactions (MSW) |
| Integration | `npm run test:integration` | Full app flows: auth lifecycle, routing, dashboard/patients, record |
| Browser E2E | `npm run test:e2e` | Playwright against an isolated local stack (builds via `vite.test.config.ts`) |
| Database | `supabase test db` | pgTAP suites `19_`–`22_` (invariants, invitations, authz, clinical search) |
| Edge | `cd supabase/functions && deno task test` | Shared helper security tests (CORS, auth gates) |
| Everything | `npm run verify` | lint + arch + typecheck + `npm test` + build + audit — the CI gate |

## Rules that keep the suite trustworthy

- **No retries, no timeout inflation to hide flakes.** Timing-sensitive
  tests synchronize on conditions (request counts, DOM queries) or
  event-loop turns, never fixed sleeps. If a test flakes, find the
  nondeterminism — the auth-lifecycle suite documents the pattern.
- **Fail closed:** test environments must resolve loopback Supabase
  endpoints; hosted project URLs abort collection. The browser suite
  builds into `.playwright-build`, never `dist`.
- **Synthetic data only.** Fixtures use clearly-marked test identities and
  swarm-safe values; production is never a test target.
- **Determinism:** injectable randomness (message selection, search
  ranking) is seeded in tests rather than mocked globally.

## Agent-session note

Repository instruction files (`AGENTS.md`) set stricter rules for
*agent-operated* sessions (no ad-hoc automated workflow runs). CI and
operator-run suites above are the project's standing gates and are
unaffected by that session-scoped rule — when in doubt, the operator
directive for the current session governs.

## Adding coverage

Co-locate unit tests beside the unit (`src/features/<f>/api/*.test.ts`,
`src/shared/lib/*.test.ts`); component tests in `tests/component/`;
cross-feature flows in `tests/integration/`; database behavior in
`supabase/tests/` with a new numbered suite per workstream. Every defect
fix ships with the regression test that would have caught it.
