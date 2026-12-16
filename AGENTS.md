# DentalLife

- Work on the existing branch. Keep the application single-clinic. Supabase Auth identifies the user and staff determines access.
- There is no separate production/dev database split: the linked Supabase project is the primary database. Apply migrations and backend changes directly as instructed in session; deploy the frontend to Cloudflare Pages when instructed. Do not block work behind production-approval gates unless the operator says otherwise in the current session.
- Use Supabase MCP (`supabase-alt`) / Supabase CLI for schema inspection and migrations. Check the project reference and live migration history first. Preserve identities, clinical data and audit history. Never print keys, tokens, signed URLs or clinical payloads. Credentials live only in backend secrets — never hardcode tokens in code or config, and never commit them.
- Use Cloudflare MCP (`cloudflare-alt`) for R2 configuration and Context7 for current dependency documentation. Keep credentials in backend secrets; frontend config carries only public keys.
- Keep routes in src/app, domain logic in src/features and reusable UI in src/shared. Only infrastructure and feature APIs import Supabase. Use feature public exports across domains.
- Use Ardia Browser exclusively for visual inspection. Do not add or run automated tests, scripted checks of user workflows, fixtures or benchmarks. Avoid routine analysis and repeated builds. Run npm run arch:check before committing.
- Keep migrations, generated types, frontend and Edge Function contracts aligned. Report unverified integrations accurately.
- PostHog is the primary error tracker (see docs/POSTHOG.md; Sentry retired in Phase 2): project 819325 via `hog` CLI / `posthog.json` (never put keys in repo config; auth is delegated OAuth in the OS keychain). Session replay, autocapture, console capture, heatmaps and performance capture beyond vitals stay opted out at project level — never re-enable without owner approval. Web vitals (LCP/INP/CLS only, no attribution, no network timing) are enabled by design in the client config (Phase 3 decision; reconciled Phase 9). Clinical data, patient identifiers and URL query strings must never go to PostHog. Production deploys run `hog error-tracking process` (source maps) before wrangler. Canonical repo: `dentallife/clinic-management-system` (org-owned since the 2026-12-16 transfer; old `SH1SHANK/...` slug redirects — do not reintroduce it in active docs/config).

## Multi-agent execution contract (mandatory)

- One **Lead Orchestrator** owns planning, shared contracts, integration, verification, and final delivery. Specialist agents are allocated per phase; independent work runs in parallel, dependent changes serialize. Agents work from current repository state and read this file plus relevant skills first.
- Roles and default file ownership (orchestrator assigns explicitly per task; a file has exactly one writer at a time):
  - **PostHog Platform Engineer** — CLI/MCP, project configuration, dashboards, flags, surveys, alerts, PostHog APIs. Sole writer for PostHog project mutations.
  - **Frontend Instrumentation Engineer** — `src/infrastructure/posthog/`, `src/shared/lib/telemetry-emit.ts`, React SDK integration, route measurement, feature events, frontend exceptions.
  - **Backend Observability Engineer** — `supabase/functions/_shared/posthog*.ts`, Edge Function instrumentation, operational events.
  - **Privacy and Security Engineer** — independent inspection of payloads, identity boundaries, SDK permissions, CSP, external processing. Read-only; reports findings, does not silently fix.
  - **Analytics Architect** — event semantics, activation metrics, dashboards/funnels/cohorts quality. Owns the event registry schema (`events.ts`) semantics.
  - **Performance and Quality Reviewer** — bundle impact, event duplication, request volume, SDK cleanup, architecture complexity. Read-only reviewer.
  - **Release and Documentation Engineer** — docs, CI integration, config hygiene, release metadata, production verification support.
- Never introduce competing telemetry adapters or duplicate PostHog SDK initializations. Only the Platform Engineer mutates shared PostHog project settings; no parallel agents may change the same project resources.
- Before changing any PostHog resource: (1) discover actual current state, (2) inspect existing equivalents, (3) validate API/tool schema, (4) apply the minimal change, (5) read back and verify. Never invent dashboard/flag/workflow/alert IDs; never claim a configuration exists until read back.
- Preserve production clinical services; do not broaden scopes to unrelated infrastructure. Complete a phase's acceptance criteria before starting the next; never silently proceed to the next phase.
- End-of-phase handoff report (one, concise): actual changes · agent contributions · PostHog resources created/modified · privacy findings · verification results · commits · deployment status · blockers · exact dependencies for the next phase. Do not stop at planning or delegation.
