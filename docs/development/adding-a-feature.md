# Adding a feature

The recipe every feature here follows. Worked examples: `patients`,
`team`, `clinical-records`.

## 1. Slice it vertically

```
src/features/<name>/
  index.ts          deliberate public surface (only re-export what others may import)
  api/              ONLY layer allowed to import Supabase; adapters + hooks
  model/            types, schemas (Zod), pure domain logic — no React, no I/O
  hooks/            stateful hooks composing api/model
  components/       presentational + composed UI (no direct Supabase imports)
  pages/            route components (lazy-loaded from src/app/RoutePages.tsx)
```

## 2. Backend first, contract last

1. Migration (if schema changes) + pgTAP coverage — see
   [migrations](migrations.md).
2. RPCs for transactional writes; reads via Data API under RLS.
3. Regenerate types (`npm run db:types`) — never hand-edit generated files
   beyond the documented hand-corrections (see DATABASE.md) —
   re-apply those after regen if the diff reverts them.

## 3. Wire it in

- Route in `src/app/router.tsx` behind the right capability guard; lazy
  page export in `src/app/RoutePages.tsx` with a contextual loading label.
- Query keys in the feature's `api/query-keys.ts` (identity-embedded).
- Command-palette entry if it is a destination or action.

## 4. States are part of the feature

Every list/detail surface ships all five states explicitly: loading
(`LoadingState`, contextual copy), empty (`EmptyState`, permission-gated
action), error (inline `ErrorState`), restricted (guard), and success
feedback (toast or inline confirmation — never before server confirm).

## 5. Verify

```bash
npm run typecheck && npm run arch:check && npm run lint
npm test && supabase test db
npm run build            # precache budget must stay green
```

Then exercise the feature against the **local stack** (synthetic data).
Production verification happens only through the release workflow.

## Anti-patterns to avoid

- Importing another feature's internals instead of its `index.ts`
  (`arch:check` will fail the build).
- New primitives that duplicate `shared/ui` — extend the shared layer.
- Client-side-only validation for rules the database must enforce.
- Status derived from user accent/theme (status colours are semantic).
