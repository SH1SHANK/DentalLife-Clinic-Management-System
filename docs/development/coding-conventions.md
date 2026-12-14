# Coding conventions

## TypeScript

- Strict mode everywhere (`tsc -b` across app, node configs, and tests).
  Never weaken `tsconfig` to silence an error.
- Prefer generated Supabase types at the infrastructure boundary; domain
  types stay in feature `model/` layers where they carry meaning.
- No non-null assertions or unsafe casts without a comment explaining the
  invariant. `unknown` + narrowing at boundaries (RPC responses, URL
  params, storage reads).

## React

- State has one owner. Server state lives in TanStack Query (identity-
  embedded keys); form state in React Hook Form + Zod; preferences in the
  shared preferences store; everything else feature-local `useState`.
- Derive values during render instead of mirroring props/state in effects.
  Effects synchronize with external systems (subscriptions, timers,
  storage events) and always clean up.
- Memoize only with a measured reason. The codebase's remaining lint
  warnings are mostly this class plus `set-state-in-effect` patterns in
  providers that intentionally synchronize external systems — each is
  pre-existing and tracked, not a license to add more.
- Components stay presentational unless they own data; pages compose,
  hooks fetch, `api/` talks to Supabase.

## Errors and logging

- User-facing errors: classified, calm, actionable copy (see the error
  family in `shared/lib/error-kind.ts`). Inline for recoverable failures;
  boundaries only for render/lazy-load failures.
- Never log request bodies, patient identifiers, tokens, or signed URLs.
  Edge logs are structured and redacted; frontend diagnostics use the
  allowlist builder in `shared/lib/diagnostics.ts`.

## Naming and comments

- Names describe content and intent (`loadPatientDirectoryExtras`, not
  `getData`). Abbreviations only where universal (`id`, `url`, `rpc`).
- Comments explain *why* (security invariants, race prevention,
  browser quirks) — never restate the next line, never leave commented-out
  code or stale TODOs. If it is not worth deleting, it is not worth commenting.

## Styling

- Tokens in `src/shared/styles/`; features consume utilities, never
  redefine globals. Status colours are semantic (danger/warning/teal/
  success) and never derived from the user's accent.
- Motion: springs from `shared/lib/spring.ts` (D3 presets) or the Motion
  library for layout transitions; always honor `prefers-reduced-motion`;
  pause off-screen/ambient animation when hidden. See
  [ui-development](ui-development.md).
