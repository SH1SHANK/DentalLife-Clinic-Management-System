/**
 * Application-wide error classification (Phase 11.8 §11).
 *
 * One classifier used at feature boundaries to turn transport/database
 * errors into a kind + safe user message + recovery hint. Raw messages,
 * codes and stack traces never reach the UI: when nothing recognizes an
 * error it collapses to `unexpected` with a generic message. Machine
 * codes stay available programmatically via `code` for logic/tests.
 *
 * This intentionally does NOT replace feature APIs: each feature still
 * owns its recovery actions (retry read, reconcile, resume upload…);
 * the classifier only decides how the failure is described.
 */

export type AppErrorKind =
  | "validation"
  | "auth"
  | "authorization"
  | "not-found"
  | "conflict"
  | "rate-limited"
  | "offline"
  | "backend-unavailable"
  | "timeout"
  | "uncertain-mutation"
  | "file-failure"
  | "stale-version"
  | "unexpected"

export interface ClassifiedError {
  kind: AppErrorKind
  /** Safe, user-facing message. Never contains raw backend text. */
  message: string
  /** Whether an automatic/human retry of the same safe read is sensible. */
  retryable: boolean
  /** Machine-readable code when the source error carries one. */
  code?: string
}

const GENERIC: Record<AppErrorKind, { message: string; retryable: boolean }> = {
  validation: { message: "Some details need attention before this can be saved.", retryable: false },
  auth: { message: "Your session needs attention. Sign in again to continue.", retryable: false },
  authorization: { message: "You don't have permission to do that.", retryable: false },
  "not-found": { message: "That record could not be found. It may have been removed.", retryable: false },
  conflict: { message: "This record changed since you loaded it. Review the latest version before saving again.", retryable: false },
  "rate-limited": { message: "Too many attempts right now. Wait a moment and try again.", retryable: true },
  offline: { message: "You're offline. Reconnect and try again — your entries are still here.", retryable: true },
  "backend-unavailable": { message: "The clinic server is unavailable right now. Check your connection and try again.", retryable: true },
  timeout: { message: "The request took too long. Check your connection and try again.", retryable: true },
  "uncertain-mutation": { message: "The connection dropped during save, so the change may or may not have been saved. Reload the record to check before saving again.", retryable: false },
  "file-failure": { message: "A file could not be transferred. Your other changes are unaffected — try the file again.", retryable: true },
  "stale-version": { message: "A new version of DentalLife is ready. Reload when you have finished your current work.", retryable: false },
  unexpected: { message: "Something went wrong. Your saved records were not changed by this error.", retryable: true },
}

export function errorStatusOf(error: unknown): number | null {
  if (!error || typeof error !== "object") return null
  const record = error as Record<string, unknown>
  if (typeof record.status === "number") return record.status
  const context = record.context as Record<string, unknown> | undefined
  if (context && typeof context.status === "number") return context.status
  if (typeof record.code === "string") {
    if (record.code === "PGRST301" || record.code === "401") return 401
    if (record.code === "42501") return 403
    if (record.code === "23505") return 409
    if (record.code === "PGRST116") return 404
  }
  return null
}

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === "string") return error
  if (error && typeof error === "object") {
    const record = error as Record<string, unknown>
    if (typeof record.message === "string") return record.message
  }
  return ""
}

function errorCodeOf(error: unknown): string | undefined {
  if (!error || typeof error !== "object") return undefined
  const code = (error as Record<string, unknown>).code
  return typeof code === "string" && code ? code : undefined
}

export function classifyError(
  error: unknown,
  context?: { offline?: boolean; fileOperation?: boolean },
): ClassifiedError {
  const status = errorStatusOf(error)
  const code = errorCodeOf(error)
  const message = errorMessageOf(error).toLowerCase()

  const make = (kind: AppErrorKind): ClassifiedError => ({
    kind,
    message: GENERIC[kind].message,
    retryable: GENERIC[kind].retryable,
    ...(code ? { code } : {}),
  })

  if (context?.offline || (typeof navigator !== "undefined" && navigator.onLine === false && /fetch|network|offline/.test(message))) {
    return make("offline")
  }
  if (status === 401) return make("auth")
  if (status === 403) return make("authorization")
  if (status === 404 || code === "PGRST116") return make("not-found")
  if (status === 409 || code === "23505") return make("conflict")
  if (status === 429) return make("rate-limited")
  if (status !== null && status >= 500) return make("backend-unavailable")

  if (/\b(502|503|504)\b|bad gateway|service unavailable|internal server error/.test(message)) {
    return make("backend-unavailable")
  }
  if (/timed out|timeout|deadline/.test(message)) return make("timeout")
  if (/too many|rate.?limit/.test(message)) return make("rate-limited")
  if (/not found|no rows|does not exist/.test(message)) return make("not-found")
  if (/conflict|already exists|unique|duplicate/.test(message)) return make("conflict")
  if (/unauthor|invalid token|jwt expired|session.*expired/.test(message)) return make("auth")
  if (/permission denied|forbidden|not authorized/.test(message)) return make("authorization")
  if (/validation|invalid.*(input|argument|value)|must be|required/.test(message)) return make("validation")
  if (context?.fileOperation && /upload|storage|object/.test(message)) return make("file-failure")
  if (/failed to fetch|network|connection|fetch/.test(message)) {
    return make(context?.fileOperation ? "file-failure" : "backend-unavailable")
  }
  if (error instanceof TypeError) return make("backend-unavailable")
  return make("unexpected")
}

/** Safe message for a feature surface; never echoes raw backend text. */
export function safeErrorMessage(error: unknown, fallback?: string): string {
  return classifyError(error).message || fallback || GENERIC.unexpected.message
}
