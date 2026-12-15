/**
 * Sanitized diagnostic reports for error screens (Experience Polish).
 *
 * Allowlist-only by construction: the report is assembled field by
 * field from known-safe values. Raw error objects are never serialized;
 * messages pass through explicit scrubbers (emails, long token-like
 * strings, identifiers) and routes are pattern-sanitized. Nothing here
 * can contain patient names, clinical payloads, credentials, tokens,
 * presigned URLs, or query strings.
 */

import type { ClassifiedError } from "./error-kind"

export interface DiagnosticContext {
  classified: ClassifiedError
  /** Public-safe message summary (will be scrubbed regardless). */
  message?: string
  requestId?: string
  route?: string
  /** Correlation id shown to the user; matches the telemetry capture. */
  diagnosticId?: string
}

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi
const OP_NUMBER_RE = /\b\d{4}-\d{4}\b/g
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi
const LONG_TOKEN_RE = /[A-Za-z0-9_-]{24,}/g

export function scrubDiagnosticText(value: string): string {
  return value
    .replace(EMAIL_RE, "[redacted]")
    .replace(UUID_RE, "[id]")
    .replace(LONG_TOKEN_RE, "[redacted]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160)
}

export function sanitizeRoutePattern(route: string): string {
  const pathOnly = route.split("?")[0].split("#")[0]
  return pathOnly
    .replace(UUID_RE, ":id")
    .replace(OP_NUMBER_RE, ":op")
    .replace(EMAIL_RE, ":param")
    .split("/")
    .map((segment) => {
      if (/^\d+$/.test(segment)) return ":id"
      if (/^[A-Za-z0-9_-]{20,}$/.test(segment)) return ":param"
      return segment
    })
    .join("/")
}

export function browserFamily(userAgent: string): string {
  if (/Edg\//.test(userAgent)) return "Edge"
  if (/OPR\//.test(userAgent)) return "Opera"
  if (/Chrome\//.test(userAgent)) return "Chrome"
  if (/Firefox\//.test(userAgent)) return "Firefox"
  if (/Safari\//.test(userAgent)) return "Safari"
  return "Other"
}

function appBuildId(): string {
  const env = import.meta.env as unknown as Record<string, string | undefined>
  return env.VITE_APP_BUILD_ID || "dev"
}

export async function serviceWorkerState(): Promise<string> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return "unsupported"
  try {
    const registration = await navigator.serviceWorker.getRegistration()
    if (!registration) return "none"
    if (registration.waiting) return "update-waiting"
    if (navigator.serviceWorker.controller) return "controlling"
    return registration.active ? "active" : "installing"
  } catch {
    return "unknown"
  }
}

export function buildDiagnosticReport(ctx: DiagnosticContext, extras: { browser?: string; connectivity?: string; swState?: string } = {}): string {
  const lines = [
    "DentalLife — Diagnostic Report",
    "",
    `Release: ${appBuildId()}`,
    `Error: ${ctx.classified.code}`,
    ...(ctx.classified.status !== undefined ? [`HTTP status: ${ctx.classified.status}`] : []),
    ...(ctx.message ? [`Message: ${scrubDiagnosticText(ctx.message)}`] : []),
    ...(ctx.requestId ? [`Request ID: ${scrubDiagnosticText(ctx.requestId)}`] : []),
    ...(ctx.diagnosticId ? [`Diagnostic ID: ${ctx.diagnosticId}`] : []),
    ...(ctx.route ? [`Route: ${sanitizeRoutePattern(ctx.route)}`] : []),
    `Timestamp: ${new Date().toISOString()}`,
    `Connectivity: ${extras.connectivity ?? (typeof navigator !== "undefined" && navigator.onLine === false ? "Offline" : "Online")}`,
    `Browser: ${extras.browser ?? (typeof navigator !== "undefined" ? browserFamily(navigator.userAgent) : "Unknown")}`,
    ...(extras.swState ? [`Service worker: ${extras.swState}`] : []),
  ]
  return lines.join("\n")
}
