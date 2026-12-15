import * as Sentry from "@sentry/react"
import { sentryConfig, supabaseConfig } from "../shared/config/env.ts"

/**
 * Sentry initialization (frontend). Loaded lazily via dynamic import from
 * supabase/client.ts so the SDK stays out of the entry chunk — the app has strict
 * initial-JS and precache budgets, and error reporting must never block
 * or bloat first paint. No-op when VITE_SENTRY_DSN is unset (local dev,
 * tests), so behavior is identical to before.
 *
 * Privacy: this is a clinical app, so `dataCollection` disables user
 * info, cookies, headers, bodies, query params, GraphQL documents and
 * database operation data. On top of that, beforeSend/beforeBreadcrumb
 * scrub free text (exception messages, log attributes, breadcrumb data)
 * for phone numbers, emails and OP numbers, strip URLs to their path,
 * and parameterise UUID path segments in transaction names — error
 * text written by app code can itself embed identifiers. Console
 * logging captures warn/error only (never `log`, whose arguments
 * become searchable attributes); console *breadcrumbs* are dropped
 * (the log pipeline above is the sanctioned path for console output).
 */

let initialized = false

const PHONE_PATTERN = /\+?\d[\d\s-]{8,}\d/g
const EMAIL_PATTERN = /[\w.+-]+@[\w-]+\.[\w.]+/g
const OP_PATTERN = /\b\d{4}-\d{4}\b/g
const UUID_SEGMENT_PATTERN =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi

function scrubText(value: string): string {
  return value
    .replace(PHONE_PATTERN, "[phone]")
    .replace(EMAIL_PATTERN, "[email]")
    .replace(OP_PATTERN, "[op]")
}

/** Scrub strings inside plain event payloads (extra/log attributes). */
function scrubUnknown(value: unknown, depth = 0): unknown {
  if (typeof value === "string") return scrubText(value)
  if (depth > 3 || value === null || typeof value !== "object") return value
  if (Array.isArray(value)) return value.map((v) => scrubUnknown(v, depth + 1))
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(value)) out[k] = scrubUnknown(v, depth + 1)
  return out
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

export function initSentry(supabaseClient?: unknown): void {
  if (initialized || import.meta.env.MODE === "test") return
  const dsn = sentryConfig.dsn
  if (!dsn) return
  initialized = true

  // Propagate traces only to same-origin and our own Edge Functions.
  // R2 presigned uploads and every other cross-origin target stay
  // untraced — an injected sentry-trace header there would fail
  // preflight and serve no diagnostic purpose.
  const tracePropagationTargets: Array<string | RegExp> = [/^\//]
  if (supabaseConfig.url) {
    const origin = supabaseConfig.url.replace(/\/$/, "")
    tracePropagationTargets.push(new RegExp(`^${escapeRegExp(origin)}/functions/`))
  }

  // Forward envelopes through our own Edge Function tunnel: same
  // origin class as the API (already CSP-allowed), immune to ingest
  // domain blockers, and project-validated server-side.
  const tunnel =
    supabaseConfig.url && supabaseConfig.anonKey
      ? `${supabaseConfig.url.replace(/\/$/, "")}/functions/v1/sentry-tunnel?apikey=${supabaseConfig.anonKey}`
      : undefined

  Sentry.init({
    dsn,
    tunnel,
    environment: import.meta.env.MODE,
    release: sentryConfig.release,
    integrations: [
      Sentry.browserTracingIntegration(),
      Sentry.consoleLoggingIntegration({ levels: ["warn", "error"] }),
    ],
    tracesSampleRate: import.meta.env.DEV ? 1.0 : 0.1,
    maxBreadcrumbs: 50,
    // Browser-extension and deploy-skew noise is never actionable here:
    // chunk-load failures after a deploy surface through the in-app
    // "new version ready" reload prompt instead of Sentry issues.
    ignoreErrors: [
      "ResizeObserver loop",
      /ChunkLoadError/i,
      /Failed to fetch dynamically imported module/i,
      /^AbortError/i,
    ],
    denyUrls: [/extensions\//i, /^chrome:\/\//i, /^moz-extension:\/\//i],
    beforeSend(event) {
      delete event.user
      if (event.request) {
        delete event.request.headers
        delete event.request.data
        delete event.request.query_string
        if (typeof event.request.url === "string") {
          event.request.url = event.request.url.split("?")[0]
        }
      }
      if (typeof event.message === "string") {
        event.message = scrubText(event.message)
      }
      if (event.exception?.values) {
        for (const value of event.exception.values) {
          if (typeof value.value === "string") {
            value.value = scrubText(value.value)
          }
        }
      }
      if (event.extra) event.extra = scrubUnknown(event.extra) as typeof event.extra
      if (typeof event.transaction === "string") {
        // Parameterise record ids (e.g. /patients/<uuid> -> /patients/:id)
        // instead of importing the router tracing integration, which
        // would pull the SDK into the entry chunk.
        event.transaction = scrubText(
          event.transaction.replace(UUID_SEGMENT_PATTERN, ":id"),
        )
      }
      return event
    },
    beforeSendLog(log) {
      if (log.attributes) {
        const attrs = Object.values(log.attributes) as unknown as Array<{
          value?: unknown
        }>
        for (const attr of attrs) {
          if (attr && typeof attr.value === "string") {
            attr.value = scrubText(attr.value)
          }
        }
      }
      if (typeof log.message === "string") {
        log.message = scrubText(log.message)
      }
      return log
    },
    beforeBreadcrumb(breadcrumb) {
      if (breadcrumb.category === "console") return null
      const data = breadcrumb.data
      if (data && typeof data.url === "string") {
        return {
          ...breadcrumb,
          data: { ...data, url: data.url.split("?")[0] },
          ...(typeof breadcrumb.message === "string"
            ? { message: scrubText(breadcrumb.message) }
            : {}),
        }
      }
      if (typeof breadcrumb.message === "string") {
        return { ...breadcrumb, message: scrubText(breadcrumb.message) }
      }
      return breadcrumb
    },
    tracePropagationTargets,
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
  })

  // Instrument the shared Supabase client for traced auth/DB spans
  // without attaching query filters or mutation payloads to telemetry.
  // The instance is passed in by the bootstrap in supabase/client.ts to
  // avoid a circular import (client -> sentry -> client).
  if (supabaseClient) {
    Sentry.instrumentSupabaseClient(supabaseClient, {
      sendOperationData: false,
    })
  }
}

export function getSentryStatus(): {
  configured: boolean
  initialized: boolean
} {
  return { configured: Boolean(sentryConfig.dsn), initialized }
}

/** Send one generic diagnostics test event. No account/patient data. */
export function captureTestEvent(): boolean {
  if (!initialized) return false
  Sentry.captureException(new Error("DentalLife diagnostics test event"))
  return true
}

/**
 * Capture a handled feature error with a stable fingerprint so one
 * outage (e.g. R2 unreachable) groups into a single issue instead of
 * one per error message. Safe no-op before init / in tests.
 */
export function captureHandledError(error: unknown, feature: string): void {
  if (!initialized) return
  Sentry.withScope((scope) => {
    scope.setTag("feature", feature)
    scope.setFingerprint([
      feature,
      error instanceof Error ? error.name : "unknown",
    ])
    Sentry.captureException(error)
  })
}
