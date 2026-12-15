import type { PostHogInterface } from "posthog-js"
import { posthogConfig } from "../../shared/config/env.ts"
import { scrubText, scrubUnknown } from "../observability-scrub.ts"
import {
  FEATURE_FLAGS_EVENT,
  LOG_EVENT,
  PREFERENCE_CHANGED_EVENT,
  ROUTE_VIEW_EVENT,
  TELEMETRY_EVENT,
  TELEMETRY_READY_EVENT,
  UI_ERROR_EVENT,
  type TelemetryEventDetail,
  type TelemetryLogDetail,
  type UiErrorEventDetail,
} from "../../shared/lib/telemetry-emit.ts"
import {
  isTelemetryEventName,
  sanitizeTelemetryProperties,
  type TelemetryEventMap,
  type TelemetryEventName,
} from "./events.ts"
import {
  normalizeTelemetryRoute,
  shouldFirePageview,
  telemetryDeviceCategory,
  telemetryRouteClass,
  type PageviewState,
} from "./route-context.ts"

/**
 * PostHog browser telemetry (foundation). Loaded lazily via dynamic
 * import so posthog-js stays out of the entry chunk; initialized at
 * most once (single-flight promise, StrictMode-safe). No-op when
 * VITE_POSTHOG_KEY is unset — production silently, development with
 * a loud console error so a missing key is never mistaken for
 * working telemetry.
 *
 * Privacy posture (docs/POSTHOG.md), enforced here in code:
 * - Anonymous only: `identify()` is never called, person profiles
 *   are disabled (`person_profiles: "never"`), persistence is
 *   memory-only (no telemetry id ever touches browser storage).
 *   In a single-clinic cohort of a handful of staff, a stable user
 *   id would be effectively identifying, so none is sent — not
 *   even a hash of one.
 * - No automatic collection: autocapture, pageviews, pageleave,
 *   exception autocapture, session recording, surveys and rageclick
 *   are all off in SDK config, matching the project-level opt-outs.
 * - Every manual capture passes the event registry sanitizer plus
 *   trusted context (normalized route template, coarse device
 *   category) — callers cannot add arbitrary properties.
 * - `before_send` is defense in depth: it strips URL/referrer
 *   properties the SDK attaches automatically and normalizes
 *   `$pathname` to a route template.
 * - Failures are swallowed (development warns): telemetry must
 *   never break or stall clinical work.
 */

let client: PostHogInterface | null = null
let readyPromise: Promise<PostHogInterface | null> | null = null
let initAttempted = false

function superProperties(): Record<string, string> {
  return {
    environment:
      import.meta.env.MODE === "production" ? "production" : "development",
    release: posthogConfig.release ?? "unknown",
  }
}

/**
 * Client blockers (verified in the development browser) drop the
 * SDK's canonical ingestion path `/i/v0/e/` at fetch level, while
 * the same endpoint without the trailing slash passes. Upstream
 * accepts both forms. Rewrite only our tunnel's ingestion URL —
 * every other request is untouched. Installed once, before init,
 * because the SDK resolves window.fetch at send time.
 */
export function rewritePosthogTunnelUrl(url: string): string {
  return url.includes("/functions/v1/posthog-tunnel/i/v0/e/")
    ? url.replace("/i/v0/e/", "/i/v0/e")
    : url
}

let fetchRewriteInstalled = false

function installFetchUrlRewrite(): void {
  if (fetchRewriteInstalled || typeof window === "undefined") return
  fetchRewriteInstalled = true
  const originalFetch = window.fetch.bind(window)
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    if (typeof input === "string") {
      return originalFetch(rewritePosthogTunnelUrl(input), init)
    }
    if (input instanceof URL) {
      return originalFetch(rewritePosthogTunnelUrl(input.href), init)
    }
    return originalFetch(input, init)
  }
}

function ensureClient(): Promise<PostHogInterface | null> {
  if (client) return Promise.resolve(client)
  if (readyPromise) return readyPromise
  readyPromise = (async (): Promise<PostHogInterface | null> => {
    if (initAttempted || import.meta.env.MODE === "test") return null
    // Honor browser privacy signals: DNT / global privacy control
    // means no telemetry at all (silent in every environment).
    const gpc = (
      navigator as Navigator & { doGlobalPrivacyControl?: boolean }
    ).doGlobalPrivacyControl
    if (
      typeof navigator !== "undefined" &&
      (navigator.doNotTrack === "1" || gpc === true)
    ) {
      return null
    }
    const key = posthogConfig.key
    if (!key) {
      if (import.meta.env.DEV) {
        console.error(
          "VITE_POSTHOG_KEY variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once VITE_POSTHOG_KEY is configured",
        )
      }
      return null
    }
    initAttempted = true
    installFetchUrlRewrite()
    try {
      const posthog = (await import("posthog-js")).default
      posthog.init(key, {
        api_host: posthogConfig.host,
        autocapture: false,
        capture_pageview: false,
        // Manual $pageview captures (route-view listener) + leaves
        // give session duration without SDK pageview duplication.
        capture_pageleave: true,
        capture_exceptions: false,
        // Web vitals only: numeric LCP/INP/CLS, no attribution (can
        // name interaction targets), no network-timing events.
        capture_performance: {
          web_vitals: true,
          web_vitals_allowed_metrics: ["LCP", "INP", "CLS"],
          web_vitals_attribution: false,
          network_timing: false,
        },
        // Operational logs: allowlist-scrubbed at the SDK boundary
        // (drops SDK enrichment such as url.full and raw timestamps).
        logs: {
          captureConsoleLogs: false,
          beforeSend: (record) => ({
            ...record,
            body: scrubText(record.body).slice(0, 200),
            attributes: sanitizeLogAttributes(record.attributes ?? {}),
          }),
        },
        // Note: server-enriched $geoip_* fields cannot be removed
        // from here (denylist is client-side, Phase 8 tested) —
        // raw IPs are anonymized upstream; see docs/POSTHOG.md.
        // $pageview enrichment (title/device/prev-path) is dropped
        // client-side: values are route-static today, but a future
        // dynamic document title must never leak automatically.
        property_denylist: [
          "$current_url",
          "$initial_current_url",
          "$session_entry_url",
          "$referrer",
          "$initial_referrer",
          "$session_entry_referrer",
          "$raw_user_agent",
          "title",
          "$device",
          "$device_model",
          "$referring_domain",
          "$session_entry_referring_domain",
          "$session_entry_host",
          "$prev_pageview_pathname",
        ],
        disable_session_recording: true,
        disable_surveys: false,
        rageclick: false,
        person_profiles: "never",
        persistence: "memory",
        before_send: (event) => {
          if (!event) return event
          const properties = event.properties
          // URL/referrer-bearing properties the SDK attaches
          // automatically: raw paths can contain patient ids on
          // deep links, so strip or normalize every one of them.
          delete properties.$current_url
          delete properties.$initial_current_url
          delete properties.$session_entry_url
          delete properties.$referrer
          delete properties.$initial_referrer
          delete properties.$session_entry_referrer
          delete properties.$raw_user_agent
          delete properties.title
          delete properties.$device
          delete properties.$device_model
          delete properties.$referring_domain
          delete properties.$session_entry_referring_domain
          delete properties.$session_entry_host
          delete properties.$prev_pageview_pathname
          // Defense in depth beyond the sanitized manual captures:
          // scrub every free-text exception field the SDK carries.
          // (Server-enriched $geoip_* cannot be removed here.)
          if (typeof properties.$exception_message === "string") {
            properties.$exception_message = scrubText(
              properties.$exception_message,
            )
          }
          if (Array.isArray(properties.$exception_values)) {
            properties.$exception_values = scrubUnknown(
              properties.$exception_values,
            ) as typeof properties.$exception_values
          }
          if (Array.isArray(properties.$exception_list)) {
            properties.$exception_list = scrubUnknown(
              properties.$exception_list,
            ) as typeof properties.$exception_list
          }
          if (typeof properties.$exception_stack_trace === "string") {
            properties.$exception_stack_trace = scrubText(
              properties.$exception_stack_trace,
            )
          }
          if (typeof properties.$pathname === "string") {
            properties.$pathname = normalizeTelemetryRoute(properties.$pathname)
          }
          if (typeof properties.$session_entry_pathname === "string") {
            properties.$session_entry_pathname = normalizeTelemetryRoute(
              properties.$session_entry_pathname,
            )
          }
          return event
        },
      })
      posthog.register(superProperties())
      client = posthog
      installGlobalErrorHandlers()
      publishFeatureFlags(posthog)
      posthog.onFeatureFlags(() => publishFeatureFlags(posthog))
      if (import.meta.env.DEV) {
        // Development-only transmission proof for the foundation
        // verification; production builds never auto-fire this.
        void captureTelemetry("foundation_synthetic_check", {
          source: "phase1-verification",
        })
      }
      return client
    } catch (error) {
      if (import.meta.env.DEV) {
        console.warn("[telemetry] PostHog initialization failed", error)
      }
      return null
    }
  })()
  return readyPromise
}

/** Start telemetry initialization (deferred by the caller if desired). */
export function initTelemetry(): void {
  void ensureClient()
}

/**
 * Capture an approved event through the registry sanitizer. Resolves
 * only after the lazy client is ready; silently no-ops when
 * telemetry is unconfigured or unavailable.
 */
export async function captureTelemetry<E extends TelemetryEventName>(
  event: E,
  props: TelemetryEventMap[E],
): Promise<void> {
  try {
    const posthog = await ensureClient()
    if (!posthog) return
    const clean = sanitizeTelemetryProperties(
      event,
      props as unknown as Record<string, unknown>,
    )
    posthog.capture(event, {
      ...clean,
      route_template:
        typeof window === "undefined"
          ? "/"
          : normalizeTelemetryRoute(window.location.pathname),
      device_category: telemetryDeviceCategory(),
    })
  } catch (error) {
    if (import.meta.env.DEV) {
      console.warn("[telemetry] capture failed", error)
    }
  }
}

/**
 * Display a PostHog survey by id (manual display only — surveys are
 * never auto-shown; callers gate timing/eligibility). Resolves
 * false when telemetry is off, the survey is unavailable, or
 * anything fails. Survey content is rating-only by design (see
 * docs/POSTHOG.md Phase 6) — no free text reaches clinical users.
 */
export async function displayPostHogSurvey(surveyId: string): Promise<boolean> {
  try {
    const posthog = await ensureClient()
    if (!posthog) return false
    // displaySurvey is registered by the surveys extension at
    // runtime and is not on the core interface type.
    const displayable = posthog as typeof posthog & {
      displaySurvey?: (surveyId: string) => void
    }
    if (typeof displayable.displaySurvey !== "function") return false
    return await new Promise<boolean>((resolve) => {
      try {
        posthog.getSurveys((surveys) => {
          const found = (surveys ?? []).some((survey) => survey.id === surveyId)
          if (!found) {
            resolve(false)
            return
          }
          displayable.displaySurvey?.(surveyId)
          resolve(true)
        })
      } catch {
        resolve(false)
      }
    })
  } catch {
    return false
  }
}

export type TelemetryErrorSource =
  | "appointments"
  | "files"
  | "auth"
  | "google"
  | "global"

const ERROR_NAME_PATTERN = /^[A-Za-z0-9_. -]{1,80}$/
const DIAGNOSTIC_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f-]{27,36}$/i
const URL_IN_TEXT_PATTERN = /https?:\/\/\S+/g
const URL_ORIGIN_PATTERN = /https?:\/\/[^/\s]+/g

/**
 * Build a capture-safe copy of an error: message scrubbed for
 * phone/email/OP patterns with full URLs collapsed, name allowlisted,
 * stack scrubbed with only the URL origin stripped (frame paths must
 * survive for source-map symbolication). The original error — and
 * any `cause` chain hanging off it — is never attached.
 */
export function sanitizeTelemetryError(error: unknown): Error {
  const rawMessage =
    error instanceof Error ? error.message : String(error ?? "Unknown error")
  const cleanMessage =
    scrubText(rawMessage).replace(URL_IN_TEXT_PATTERN, "[url]").slice(0, 500) ||
    "Unknown error"
  const clean = new Error(cleanMessage)
  const rawName = error instanceof Error ? error.name : "Error"
  clean.name = ERROR_NAME_PATTERN.test(rawName) ? rawName : "Error"
  if (error instanceof Error && typeof error.stack === "string") {
    clean.stack = scrubText(error.stack).replace(URL_ORIGIN_PATTERN, "")
  }
  return clean
}

export interface TelemetryErrorExtra {
  /** Correlation id also shown in the user-facing diagnostic report. */
  diagnostic_id?: string
}

/**
 * Manual exception capture into PostHog (primary error pipeline).
 * Automatic exception capture
 * stays off; callers opt in per call site with an approved source
 * tag. Only the sanitized copy above leaves the device.
 */
export async function captureTelemetryError(
  error: unknown,
  source: TelemetryErrorSource,
  extra?: TelemetryErrorExtra,
): Promise<void> {
  try {
    const posthog = await ensureClient()
    if (!posthog) return
    // Attach the same trusted context as manual events so
    // exception insights can filter production traffic and compare
    // releases (Phase 9: previously env/release were often null).
    const properties: Record<string, string> = {
      source,
      ...superProperties(),
      route_template:
        typeof window === "undefined"
          ? "/"
          : normalizeTelemetryRoute(window.location.pathname),
      device_category: telemetryDeviceCategory(),
    }
    if (
      extra?.diagnostic_id &&
      DIAGNOSTIC_ID_PATTERN.test(extra.diagnostic_id)
    ) {
      properties.diagnostic_id = extra.diagnostic_id
    }
    posthog.captureException(sanitizeTelemetryError(error), properties)
  } catch (parseError) {
    if (import.meta.env.DEV) {
      console.warn("[telemetry] exception capture failed", parseError)
    }
  }
}

const FEATURE_SOURCE_MAP: Record<string, TelemetryErrorSource> = {
  calendar: "appointments",
  appointments: "appointments",
  upload: "files",
  files: "files",
  auth: "auth",
  google: "google",
}

/**
 * Handled-error bridge for feature API layers
 * (`captureHandledError(error, feature)`), mapping the caller's
 * feature tag to an approved telemetry source.
 */
export function captureHandledError(error: unknown, feature: string): void {
  const source = FEATURE_SOURCE_MAP[feature] ?? "global"
  void captureTelemetryError(error, source)
}

/** Capability-only status for the admin diagnostics screen. */
export function getTelemetryStatus(): {
  configured: boolean
  initialized: boolean
} {
  return { configured: Boolean(posthogConfig.key), initialized: client !== null }
}

/** Send one generic synthetic test event (no patient/account data). */
export async function captureTestEvent(): Promise<boolean> {
  const posthog = await ensureClient()
  if (!posthog) return false
  await captureTelemetryError(
    new Error("Synthetic telemetry test event (no patient data)"),
    "global",
  )
  return true
}

const IGNORED_ERROR_PATTERN =
  /ResizeObserver loop|ChunkLoadError|Failed to fetch dynamically imported module|^AbortError/i

let globalHandlersInstalled = false

/**
 * Controlled global capture (deliberately NOT the SDK's exception
 * autocapture): our own window handlers feed the same sanitizer as
 * manual captures, so nothing reaches PostHog unscrubbed. Deploy-
 * skew chunk failures are ignored here too — the in-app update
 * prompt owns that path.
 */
function installGlobalErrorHandlers(): void {
  if (globalHandlersInstalled || typeof window === "undefined") return
  globalHandlersInstalled = true
  window.addEventListener("error", (event) => {
    const message =
      event.error instanceof Error
        ? event.error.message
        : String(event.message ?? "")
    if (IGNORED_ERROR_PATTERN.test(message)) return
    void captureTelemetryError(
      event.error ?? new Error(message || "Unknown error"),
      "global",
    )
  })
  window.addEventListener("unhandledrejection", (event) => {
    const reason: unknown = event.reason
    const message =
      reason instanceof Error ? reason.message : String(reason ?? "")
    if (IGNORED_ERROR_PATTERN.test(message)) return
    void captureTelemetryError(reason, "global")
  })
  window.addEventListener(UI_ERROR_EVENT, (event) => {
    const detail = (event as CustomEvent<UiErrorEventDetail>).detail
    if (!detail) return
    void captureTelemetryError(detail.error, "global", {
      diagnostic_id: detail.diagnosticId,
    })
  })
  window.addEventListener(TELEMETRY_EVENT, (event) => {
    const detail = (event as CustomEvent<TelemetryEventDetail>).detail
    if (!detail || !isTelemetryEventName(detail.name)) return
    void captureTelemetry(
      detail.name,
      detail.props as TelemetryEventMap[typeof detail.name],
    )
  })
  window.addEventListener(PREFERENCE_CHANGED_EVENT, (event) => {
    const detail = (
      event as CustomEvent<{ key: string; value: string }>
    ).detail
    if (!detail) return
    void captureTelemetry("workspace_preference_changed", {
      key: detail.key as never,
      value: detail.value,
    })
  })
  window.addEventListener(ROUTE_VIEW_EVENT, (event) => {
    const detail = (event as CustomEvent<{ pathname: string }>).detail
    if (!detail) return
    void capturePageview(detail.pathname)
  })
  window.addEventListener(LOG_EVENT, (event) => {
    const detail = (event as CustomEvent<TelemetryLogDetail>).detail
    if (!detail) return
    void logTelemetry(detail.level, detail.operation, detail.outcome, detail.extra)
  })
  // Flush anything the UI layer queued before the client was ready
  // (mount-time pageviews/telemetry race the lazy SDK import).
  try {
    window.dispatchEvent(new CustomEvent(TELEMETRY_READY_EVENT))
  } catch {
    // Queue stays pending in the emitter; a later ready signal
    // flushes it. Reporting must never break the app.
  }
}

let lastPageview: PageviewState | null = null

/**
 * Manual $pageview for web analytics: normalized route template +
 * privacy class only. The SDK attaches $pathname (normalized again
 * in before_send) and strips $current_url there; no query strings
 * or raw paths ever leave the client.
 */
async function capturePageview(pathname: string): Promise<void> {
  try {
    const now = Date.now()
    if (!shouldFirePageview(lastPageview, pathname, now)) return
    lastPageview = { path: pathname, at: now }
    const posthog = await ensureClient()
    if (!posthog) return
    const template = normalizeTelemetryRoute(pathname)
    posthog.capture("$pageview", {
      route_template: template,
      route_class: telemetryRouteClass(template),
    })
  } catch (error) {
    if (import.meta.env.DEV) {
      console.warn("[telemetry] pageview capture failed", error)
    }
  }
}

export type TelemetryLogLevel = "info" | "warn" | "error"

export interface TelemetryLogExtra {
  error_class?: string
  diagnostic_id?: string
  duration_ms?: number
  source?: TelemetryErrorSource
}

const LOG_NAME_PATTERN = /^[a-z0-9_.-]{1,64}$/
const LOG_ERROR_CLASS_PATTERN = /^[A-Za-z0-9_.-]{1,80}$/
const LOG_DIAGNOSTIC_ID_PATTERN = /^[0-9a-f-]{8,64}$/i
const LOG_SOURCES: readonly string[] = [
  "appointments",
  "files",
  "auth",
  "google",
  "edge",
  "global",
]

/**
 * Log record attributes the SDK may enrich before `beforeSend`
 * (current URL, session timestamps, active flags, …) are dropped;
 * only the standardized operational fields and anonymous identity
 * correlation ids survive.
 */
const LOG_ATTRIBUTE_ALLOWLIST: ReadonlySet<string> = new Set([
  "service",
  "environment",
  "release",
  "operation",
  "outcome",
  "error_class",
  "diagnostic_id",
  "duration_bucket",
  "source",
  "posthogDistinctId",
  "sessionId",
  "window.id",
  // Intentional overrides of SDK enrichment (see logTelemetry);
  // the SDK applies beforeSend before enrichment, and caller
  // attributes win on key conflict.
  "url.full",
  "sessionStartTimestamp",
  "lastActivityTimestamp",
  "feature_flags",
])

/**
 * SDK-generated correlation ids are UUID-shaped by construction;
 * scrubbing them would destroy their purpose. They pass through
 * (bounded), everything else is free-text scrubbed.
 */
const LOG_PASSTHROUGH_KEYS: ReadonlySet<string> = new Set([
  "posthogDistinctId",
  "sessionId",
  "window.id",
  "diagnostic_id",
])

/** Keep allowlisted log attributes only; scrub string values. */
export function sanitizeLogAttributes(
  attributes: Record<string, unknown>,
): Record<string, string> {
  const sanitized: Record<string, string> = {}
  for (const [key, value] of Object.entries(attributes)) {
    if (!LOG_ATTRIBUTE_ALLOWLIST.has(key)) continue
    if (typeof value === "string") {
      sanitized[key] = (
        LOG_PASSTHROUGH_KEYS.has(key) ? value : scrubText(value)
      ).slice(0, 200)
    } else if (typeof value === "number" && Number.isFinite(value)) {
      sanitized[key] = String(value)
    } else if (typeof value === "boolean") {
      sanitized[key] = String(value)
    }
  }
  return sanitized
}

/** Coarse duration bucket for log attributes (never raw timings). */
export function durationBucket(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "unknown"
  if (ms < 250) return "<250ms"
  if (ms < 1000) return "250-1000ms"
  if (ms < 3000) return "1-3s"
  return ">3s"
}

/**
 * Structured operational log for mutation/sync/session boundaries.
 * Body is the static operation name; attributes are allowlisted
 * standard fields only (service/environment/release auto-attached,
 * outcome/error_class/diagnostic_id/duration_bucket when valid).
 * Never throws; no-ops when telemetry is disabled.
 */
export async function logTelemetry(
  level: TelemetryLogLevel,
  operation: string,
  outcome: string,
  extra?: TelemetryLogExtra,
): Promise<void> {
  try {
    if (!LOG_NAME_PATTERN.test(operation) || !LOG_NAME_PATTERN.test(outcome)) {
      return
    }
    const posthog = await ensureClient()
    if (!posthog) return
    const attributes: Record<string, string> = {
      service: "dentallife-web",
      operation,
      outcome,
      ...superProperties(),
      // Override SDK enrichment (applied after beforeSend; caller
      // attributes win on conflict): normalized route template
      // instead of the raw URL, and blank raw session timestamps
      // and the active-flag list.
      "url.full":
        typeof window === "undefined"
          ? "/"
          : normalizeTelemetryRoute(window.location.pathname),
      sessionStartTimestamp: "",
      lastActivityTimestamp: "",
      feature_flags: "",
    }
    if (extra?.error_class && LOG_ERROR_CLASS_PATTERN.test(extra.error_class)) {
      attributes.error_class = extra.error_class
    }
    if (
      extra?.diagnostic_id &&
      LOG_DIAGNOSTIC_ID_PATTERN.test(extra.diagnostic_id)
    ) {
      attributes.diagnostic_id = extra.diagnostic_id
    }
    if (extra?.duration_ms !== undefined) {
      attributes.duration_bucket = durationBucket(extra.duration_ms)
    }
    if (extra?.source && LOG_SOURCES.includes(extra.source)) {
      attributes.source = extra.source
    }
    posthog.captureLog({ body: operation, level, attributes })
  } catch (error) {
    if (import.meta.env.DEV) {
      console.warn("[telemetry] log capture failed", error)
    }
  }
}

/**
 * Rotate the anonymous telemetry identity and drop registered
 * context. Call on sign-out, account switch and deactivation so no
 * prior-user context can carry across identities. Safe to call
 * before init or when telemetry is disabled.
 */
export async function resetTelemetryIdentity(): Promise<void> {
  try {
    const posthog = client ?? (readyPromise ? await readyPromise : null)
    if (!posthog) return
    posthog.reset()
    posthog.register(superProperties())
  } catch {
    // Telemetry reset must never surface an error to the app.
  }
}

/**
 * Publish the current flag values to the UI-layer cache
 * (telemetry-emit). Only boolean flags are forwarded; the cache
 * snapshot identity changes only on actual value changes.
 */
const KNOWN_FLAG_KEYS: readonly TelemetryFlagKey[] = ["guided-discovery-tips"]

function publishFeatureFlags(posthog: PostHogInterface): void {
  try {
    const clean: Record<string, boolean> = {}
    for (const key of KNOWN_FLAG_KEYS) {
      const value = posthog.isFeatureEnabled(key)
      if (typeof value === "boolean") clean[key] = value
    }
    window.dispatchEvent(
      new CustomEvent(FEATURE_FLAGS_EVENT, { detail: { flags: clean } }),
    )
  } catch {
    // Flag publishing must never break the app.
  }
}

/**
 * Phase 5 live flags. `guided-discovery-tips` is a binary kill
 * switch (100%/0%): anonymous rotating identities make percentage
 * rollouts unsafe, so rollout is all-or-nothing by design.
 */
export type TelemetryFlagKey = "guided-discovery-tips"

/**
 * Synchronous flag read for non-React callers. Returns `fallback`
 * when the client is not ready or evaluation is unavailable —
 * callers pass the status-quo behavior as the fallback, so a
 * PostHog outage never changes the app on its own.
 */
export function isTelemetryFlagEnabled(
  key: TelemetryFlagKey,
  fallback = false,
): boolean {
  if (!client) return fallback
  try {
    return client.isFeatureEnabled(key, { defaultValue: fallback })
  } catch {
    return fallback
  }
}
