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

export const UI_ERROR_EVENT = "dentallife:ui-error"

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
  try {
    window.dispatchEvent(
      new CustomEvent<UiErrorEventDetail>(UI_ERROR_EVENT, {
        detail: { error, diagnosticId },
      }),
    )
  } catch {
    // Reporting must never break the error screen itself.
  }
  return diagnosticId
}
