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
 * database operation data. Errors/traces must not carry patient or
 * session data. Console logging captures warn/error only (never `log`,
 * whose arguments become searchable attributes).
 */

let initialized = false

export function initSentry(supabaseClient?: unknown): void {
  if (initialized || import.meta.env.MODE === "test") return
  const dsn = sentryConfig.dsn
  if (!dsn) return
  initialized = true

  const tracePropagationTargets: Array<string | RegExp> = [/^\//]
  if (supabaseConfig.url) tracePropagationTargets.push(supabaseConfig.url)

  Sentry.init({
    dsn,
    environment: import.meta.env.MODE,
    release: sentryConfig.release,
    integrations: [
      Sentry.browserTracingIntegration(),
      Sentry.consoleLoggingIntegration({ levels: ["warn", "error"] }),
    ],
    tracesSampleRate: import.meta.env.DEV ? 1.0 : 0.1,
    maxBreadcrumbs: 50,
    // Defense in depth over dataCollection: strip anything that could
    // identify an account or carry clinical payloads (URLs keep only
    // their path — query strings can embed record identifiers).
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
      return event
    },
    beforeBreadcrumb(breadcrumb) {
      const data = breadcrumb.data
      if (data && typeof data.url === "string") {
        return { ...breadcrumb, data: { ...data, url: data.url.split("?")[0] } }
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
