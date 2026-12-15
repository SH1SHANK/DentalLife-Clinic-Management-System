/**
 * Shared free-text scrubbers for observability payloads (error
 * messages, log attributes, stack strings). Extracted from the
 * Sentry client so the PostHog pipeline applies the identical
 * redaction: phone numbers, email addresses and OP numbers never
 * leave the device inside diagnostics. Pure functions, no SDK
 * imports — safe for either pipeline to depend on.
 */

const PHONE_PATTERN = /\+?\d[\d\s-]{8,}\d/g
const EMAIL_PATTERN = /[\w.+-]+@[\w-]+\.[\w.]+/g
const OP_PATTERN = /\b\d{4}-\d{4}\b/g

export function scrubText(value: string): string {
  return value
    .replace(PHONE_PATTERN, "[phone]")
    .replace(EMAIL_PATTERN, "[email]")
    .replace(OP_PATTERN, "[op]")
}

/** Scrub strings inside plain payloads (extra/log attributes). */
export function scrubUnknown(value: unknown, depth = 0): unknown {
  if (typeof value === "string") return scrubText(value)
  if (depth > 3 || value === null || typeof value !== "object") return value
  if (Array.isArray(value)) return value.map((v) => scrubUnknown(v, depth + 1))
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(value)) out[k] = scrubUnknown(v, depth + 1)
  return out
}
