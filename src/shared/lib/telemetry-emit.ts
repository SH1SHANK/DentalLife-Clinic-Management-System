/**
 * UI-error reporting channel between the app layer (error
 * boundaries) and infrastructure observability clients.
 *
 * Architecture rules forbid app-layer files from importing
 * infrastructure directly, so boundaries dispatch a window CustomEvent
 * and the telemetry client (infrastructure) listens. The event
 * carries the original Error object (same realm, never serialized)
 * plus a generated diagnostic id that is also shown in the
 * user-facing diagnostic report, so a user-reported id correlates
 * with the captured issue. Each distinct error object is reported
 * once (boundary hook + fallback render both call this).
 */


export const FEATURE_FLAGS_EVENT = "dentallife:feature-flags"

export interface FeatureFlagsDetail {
  flags: Record<string, boolean>
}

const EMPTY_FLAG_SNAPSHOT: Readonly<Record<string, boolean>> = {}
let flagSnapshot: Readonly<Record<string, boolean>> = EMPTY_FLAG_SNAPSHOT
const flagListeners = new Set<() => void>()

function featureFlagsEqual(
  a: Readonly<Record<string, boolean>>,
  b: Readonly<Record<string, boolean>>,
): boolean {
  const aKeys = Object.keys(a)
  if (aKeys.length !== Object.keys(b).length) return false
  return aKeys.every((key) => a[key] === b[key])
}

if (typeof window !== "undefined") {
  window.addEventListener(FEATURE_FLAGS_EVENT, (event) => {
    const detail = (event as CustomEvent<FeatureFlagsDetail>).detail
    if (!detail?.flags) return
    const clean: Record<string, boolean> = {}
    for (const [key, value] of Object.entries(detail.flags)) {
      if (typeof value === "boolean") clean[key] = value
    }
    if (featureFlagsEqual(flagSnapshot, clean)) return
    flagSnapshot = clean
    for (const listener of flagListeners) listener()
  })
}

/** Stable snapshot for useSyncExternalStore (referentially stable). */
export function getFeatureFlagSnapshot(): Readonly<Record<string, boolean>> {
  return flagSnapshot
}

export function getFeatureFlagServerSnapshot(): Readonly<Record<string, boolean>> {
  return EMPTY_FLAG_SNAPSHOT
}

export function subscribeFeatureFlags(listener: () => void): () => void {
  flagListeners.add(listener)
  return () => {
    flagListeners.delete(listener)
  }
}

export const UI_ERROR_EVENT = "dentallife:ui-error"
export const TELEMETRY_READY_EVENT = "dentallife:telemetry-ready"

export interface UiErrorEventDetail {
  error: unknown
  diagnosticId: string
}

const reportedErrors = new WeakSet<object>()
let lastDiagnosticId: string | null = null

function newDiagnosticId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID()
  }
  return `diag-${Date.now()}-${Math.floor(Math.random() * 1e9)}`
}

export interface TelemetryLogDetail {
  level: "info" | "warn" | "error"
  operation: string
  outcome: string
  extra?: Record<string, string | number>
}

type QueuedTelemetryEvent =
  | { kind: "ui-error"; detail: UiErrorEventDetail }
  | { kind: "telemetry"; detail: TelemetryEventDetail }
  | { kind: "route-view"; detail: { pathname: string } }
  | { kind: "log"; detail: TelemetryLogDetail }

const MAX_QUEUED_EVENTS = 50
const pendingEvents: QueuedTelemetryEvent[] = []
let telemetryReady = false

function dispatchQueued(event: QueuedTelemetryEvent): void {
  try {
    if (event.kind === "ui-error") {
      window.dispatchEvent(
        new CustomEvent<UiErrorEventDetail>(UI_ERROR_EVENT, {
          detail: event.detail,
        }),
      )
    } else if (event.kind === "telemetry") {
      window.dispatchEvent(
        new CustomEvent<TelemetryEventDetail>(TELEMETRY_EVENT, {
          detail: event.detail,
        }),
      )
    } else if (event.kind === "route-view") {
      window.dispatchEvent(
        new CustomEvent<{ pathname: string }>(ROUTE_VIEW_EVENT, {
          detail: event.detail,
        }),
      )
    } else {
      window.dispatchEvent(
        new CustomEvent<TelemetryLogDetail>(LOG_EVENT, {
          detail: event.detail,
        }),
      )
    }
  } catch {
    // Reporting must never break the calling workflow.
  }
}

function enqueueOrDispatch(event: QueuedTelemetryEvent): void {
  if (telemetryReady) {
    dispatchQueued(event)
    return
  }
  if (pendingEvents.length < MAX_QUEUED_EVENTS) pendingEvents.push(event)
}

if (typeof window !== "undefined") {
  window.addEventListener(TELEMETRY_READY_EVENT, () => {
    telemetryReady = true
    const queued = pendingEvents.splice(0, pendingEvents.length)
    for (const event of queued) dispatchQueued(event)
  })
}

/**
 * Report a UI/render error to observability clients. Returns the
 * diagnostic id (stable per error object) or "" when there is no
 * error to report.
 */
export function reportUiError(error: unknown): string {
  if (error === null || error === undefined) return ""
  const isObject = typeof error === "object"
  if (isObject && reportedErrors.has(error as object)) {
    return lastDiagnosticId ?? ""
  }
  if (isObject) reportedErrors.add(error as object)
  const diagnosticId = newDiagnosticId()
  lastDiagnosticId = diagnosticId
  enqueueOrDispatch({ kind: "ui-error", detail: { error, diagnosticId } })
  return diagnosticId
}

export const TELEMETRY_EVENT = "dentallife:telemetry-event"
export const LOG_EVENT = "dentallife:log"
export const ROUTE_VIEW_EVENT = "dentallife:route-view"
export const PREFERENCE_CHANGED_EVENT = "dentallife:preference-changed"

export interface TelemetryEventDetail {
  name: string
  props: Record<string, unknown>
}

/**
 * Report a typed product-analytics event (see the registry in
 * infrastructure/posthog/events.ts). Props are validated by the
 * client-side allowlist sanitizer before capture — callers must
 * still only pass approved enum/bucket values, never identifiers
 * or free-form text.
 */
export function reportTelemetryEvent(
  name: string,
  props: Record<string, unknown>,
): void {
  enqueueOrDispatch({ kind: "telemetry", detail: { name, props } })
}

/** Report a route view for web analytics (normalized downstream). */
export function reportRouteView(pathname?: string): void {
  const path =
    pathname ??
    (typeof window !== "undefined" ? window.location.pathname : "/")
  enqueueOrDispatch({ kind: "route-view", detail: { pathname: path } })
}

/**
 * Report a structured operational log record (mutation outcomes,
 * session lifecycle, sync results). The client sanitizes every
 * attribute before capture; callers pass enums/buckets only.
 */
export function reportLogEvent(detail: TelemetryLogDetail): void {
  enqueueOrDispatch({ kind: "log", detail })
}
