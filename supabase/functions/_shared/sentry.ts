import * as Sentry from "@sentry/deno"

/**
 * Sentry initialization for Supabase Edge Functions (Deno SDK).
 *
 * DSN comes from the SENTRY_DSN Edge secret; when unset (local dev,
 * tests) initialization is skipped and the capture helpers are no-ops,
 * so functions behave exactly as before. Call `initSentry()` once from
 * the shared request envelope (clinic-edge.ts), which every function
 * imports.
 *
 * Privacy: `dataCollection` disables user info, cookies, headers,
 * bodies, query params and database operation data — clinical query
 * filters/payloads must never leave for Sentry. Expected auth errors
 * are domain responses handled by callers and are never captured here.
 */

let initialized = false

function parseTracesSampleRate(): number {
  const raw = Deno.env.get("SENTRY_TRACES_SAMPLE_RATE")
  const parsed = raw ? Number.parseFloat(raw) : Number.NaN
  if (Number.isFinite(parsed)) return Math.min(1, Math.max(0, parsed))
  return 0.1
}

export function initSentry(): void {
  if (initialized) return
  const dsn = Deno.env.get("SENTRY_DSN")?.trim()
  if (!dsn) return
  initialized = true
  Sentry.init({
    dsn,
    environment: Deno.env.get("SENTRY_ENVIRONMENT")?.trim() || "production",
    release: Deno.env.get("SENTRY_RELEASE")?.trim() || undefined,
    tracesSampleRate: parseTracesSampleRate(),
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      graphQL: { document: false },
      genAI: { inputs: false, outputs: false },
    },
    integrations: [
      Sentry.consoleLoggingIntegration({ levels: ["warn", "error"] }),
    ],
  })
}

/**
 * Instrument a Supabase client created by the shared factories so auth
 * and database operations emit spans. No-op until initSentry() ran with
 * a DSN. Operation data (query filters, mutation bodies) is never sent.
 */
export function instrumentSupabase<T>(client: T): T {
  if (initialized) {
    Sentry.instrumentSupabaseClient(client, { sendOperationData: false })
  }
  return client
}

/**
 * Capture an unexpected Edge error and flush before the response is
 * returned — the Edge runtime may freeze the isolate right after, so
 * fire-and-forget reporting could lose the event.
 */
export async function captureEdgeError(error: unknown): Promise<void> {
  if (!initialized) return
  Sentry.captureException(error)
  await Sentry.flush(2000).catch(() => undefined)
}
