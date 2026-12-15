/**
 * Shared free-text scrubbers for observability payloads (error
 * messages, log attributes, stack strings). Used by the PostHog
 * pipeline (browser capture normalization and error sanitization):
 * phone numbers, email addresses, OP numbers, record UUIDs and
 * bearer/JWT tokens never leave the device inside diagnostics.
 * Pure functions, no SDK imports. Mirrored in the Edge adapter
 * (`supabase/functions/_shared/posthog.ts`) — keep in sync.
 */

const PHONE_PATTERN = /\+?\d[\d\s-]{8,}\d/g
const EMAIL_PATTERN = /[\w.+-]+@[\w-]+\.[\w.]+/g
const OP_PATTERN = /\b\d{4}-\d{4}\b/g
const UUID_PATTERN =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi
const JWT_PATTERN = /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g
const BEARER_PATTERN = /\bBearer\s+[A-Za-z0-9._-]{10,}/gi

export function scrubText(value: string): string {
  // Identifiers/tokens first: the phone pattern would otherwise
  // partially consume UUID digit runs before the UUID rule applies.
  return value
    .replace(UUID_PATTERN, "[id]")
    .replace(JWT_PATTERN, "[token]")
    .replace(BEARER_PATTERN, "Bearer [token]")
    .replace(EMAIL_PATTERN, "[email]")
    .replace(PHONE_PATTERN, "[phone]")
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
