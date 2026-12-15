/**
 * Sentry initialization for Supabase Edge Functions (Deno SDK), loaded
 * lazily and defensively.
 *
 * The Deno SDK needs Node-compat/import-hook support that the
 * Supabase Edge isolate does not provide: a static import crashed
 * every function at boot in production (WORKER_ERROR on all routes,
 * 2026-12-15). Observability must never take down clinical endpoints,
 * so the SDK is dynamic-imported and ANY load/init failure simply
 * leaves Sentry disabled — functions behave exactly as before.
 *
 * DSN comes from the SENTRY_DSN Edge secret; unset = disabled. Call
 * `initSentry()` once from the shared request envelope
 * (clinic-edge.ts), which every function imports.
 *
 * Privacy: `dataCollection` disables user info, cookies, headers,
 * bodies, query params and database operation data — clinical query
 * filters/payloads must never leave for Sentry. Expected auth errors
 * are domain responses handled by callers and are never captured here.
 */

type SentryDeno = typeof import("@sentry/deno")
type SentryInitOptions = NonNullable<Parameters<SentryDeno["init"]>[0]>
type BeforeSendEvent = Parameters<
  NonNullable<SentryInitOptions["beforeSend"]>
>[0]
type BeforeSendLog = Parameters<
  NonNullable<SentryInitOptions["beforeSendLog"]>
>[0]

let sdk: SentryDeno | null = null
let loadPromise: Promise<SentryDeno | null> | null = null
let initAttempted = false

function loadSdk(): Promise<SentryDeno | null> {
  loadPromise ??= import("@sentry/deno")
    .then((m) => {
      sdk = m
      return m
    })
    .catch(() => null)
  return loadPromise
}

function parseTracesSampleRate(): number {
  const raw = Deno.env.get("SENTRY_TRACES_SAMPLE_RATE")
  const parsed = raw ? Number.parseFloat(raw) : Number.NaN
  if (Number.isFinite(parsed)) return Math.min(1, Math.max(0, parsed))
  return 0.1
}

export function initSentry(): void {
  if (initAttempted) return
  const dsn = Deno.env.get("SENTRY_DSN")?.trim()
  if (!dsn) return
  initAttempted = true
  void loadSdk()
    .then((Sentry) => {
      if (!Sentry) return
      Sentry.init({
        dsn,
        environment: Deno.env.get("SENTRY_ENVIRONMENT")?.trim() ||
          "production",
        release: Deno.env.get("SENTRY_RELEASE")?.trim() || undefined,
        tracesSampleRate: parseTracesSampleRate(),
        maxBreadcrumbs: 50,
        beforeSend(event: BeforeSendEvent) {
          delete event.user
          if (event.request) {
            delete event.request.headers
            delete event.request.data
            delete event.request.query_string
          }
          const scrub = (s: string) =>
            s
              .replace(/\+?\d[\d\s-]{8,}\d/g, "[phone]")
              .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[email]")
              .replace(/\b\d{4}-\d{4}\b/g, "[op]")
          if (typeof event.message === "string") {
            event.message = scrub(event.message)
          }
          for (const value of event.exception?.values ?? []) {
            if (typeof value.value === "string") value.value = scrub(value.value)
          }
          if (event.extra) {
            const scrubUnknown = (value: unknown, depth = 0): unknown => {
              if (typeof value === "string") return scrub(value)
              if (depth > 3 || value === null || typeof value !== "object") return value
              if (Array.isArray(value)) return value.map((v) => scrubUnknown(v, depth + 1))
              const out: Record<string, unknown> = {}
              for (const [k, v] of Object.entries(value)) out[k] = scrubUnknown(v, depth + 1)
              return out
            }
            event.extra = scrubUnknown(event.extra) as typeof event.extra
          }
          return event
        },
        beforeSendLog(log: BeforeSendLog) {
          if (log.attributes) {
            const attrs = Object.values(log.attributes) as unknown as Array<{
              value?: unknown
            }>
            for (const attr of attrs) {
              if (attr && typeof attr.value === "string") {
                attr.value = attr.value
                  .replace(/\+?\d[\d\s-]{8,}\d/g, "[phone]")
                  .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[email]")
                  .replace(/\b\d{4}-\d{4}\b/g, "[op]")
              }
            }
          }
          if (typeof log.message === "string") {
            log.message = log.message
              .replace(/\+?\d[\d\s-]{8,}\d/g, "[phone]")
              .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[email]")
              .replace(/\b\d{4}-\d{4}\b/g, "[op]")
          }
          return log
        },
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
    })
    .catch(() => undefined)
}

/**
 * Instrument a Supabase client created by the shared factories so auth
 * and database operations emit spans. No-op until the SDK loaded and
 * initialized. Operation data (query filters, mutation bodies) is
 * never sent.
 */
export function instrumentSupabase<T>(client: T): T {
  if (sdk && initAttempted) {
    sdk.instrumentSupabaseClient(client, { sendOperationData: false })
  }
  return client
}

/**
 * Capture an unexpected Edge error and flush before the response is
 * returned — the Edge runtime may freeze the isolate right after, so
 * fire-and-forget reporting could lose the event. Awaits the in-flight
 * SDK load (started by initSentry) so early failures are still sent;
 * any SDK failure is swallowed.
 */
export async function captureEdgeError(error: unknown): Promise<void> {
  if (!initAttempted) return
  const Sentry = sdk ?? (await loadSdk().catch(() => null))
  if (!Sentry) return
  try {
    Sentry.captureException(error)
    await Sentry.flush(2000).catch(() => undefined)
  } catch {
    // Reporting must never mask the real error response.
  }
}
