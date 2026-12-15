import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "./database.types.ts"
import {
  isSupabaseConfigured,
  sentryConfig,
  supabaseConfig,
} from "../../shared/config/env.ts"

/**
 * Auth callback error captured synchronously at module init, before the
 * Supabase client parses and strips the URL (Phase 11.8 §9). Only the
 * presence/type of an error is retained — never tokens or descriptions.
 */
export const authCallbackError: { type: string | null } | null = (() => {
  if (typeof window === "undefined") return null
  try {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""))
    const search = new URLSearchParams(window.location.search)
    const hasError =
      hash.get("error") ||
      hash.get("error_description") ||
      search.get("error") ||
      search.get("error_description")
    if (!hasError) return null
    return { type: hash.get("type") ?? search.get("type") }
  } catch {
    return null
  }
})()

export const supabase: SupabaseClient<Database> | null =
  isSupabaseConfigured && supabaseConfig.url && supabaseConfig.anonKey
    ? createClient<Database>(supabaseConfig.url, supabaseConfig.anonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          experimental: { passkey: true },
        },
      })
    : null

export { isSupabaseConfigured }

// Observability bootstrap: Sentry is loaded lazily from here — the
// first infrastructure module every feature API touches — so the SDK
// stays out of the entry chunk and app-layer files never import
// infrastructure directly (arch:check). A load failure is non-fatal.
// Test mode stays hermetic: .env.local carries a real DSN, and SDK
// instrumentation must not wrap the doubles the auth suites drive.
if (sentryConfig.dsn && import.meta.env.MODE !== "test") {
  void import("../sentry.ts")
    .then((m) => m.initSentry(supabase))
    .catch(() => undefined)
}

// PostHog telemetry follows the same lazy bootstrap path (privacy
// contract in infrastructure/posthog/client.ts). Unlike Sentry it
// runs even with no key configured so development builds surface
// the missing-key error loudly; production no-ops silently.
if (import.meta.env.MODE !== "test") {
  void import("../posthog/index.ts")
    .then((m) => m.initTelemetry())
    .catch(() => undefined)
}
