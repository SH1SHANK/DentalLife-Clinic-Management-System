/**
 * Post-sign-in return path (e.g. an expired session on /patients/<id>
 * followed by Google sign-in must land back on that record, not the
 * landing page). The path is kept in browser storage — never in the
 * OAuth redirectTo, which would need a Supabase allow-list entry per
 * deep path. Round-trips through the identity provider return to the
 * same tab, so sessionStorage suffices — a localStorage mirror would
 * outlive the episode and bounce later loads to stale destinations.
 * Same-origin paths only; auth-owned routes and
 * the invite flow manage their own destinations and are excluded.
 */

const RETURN_TO_KEY = "dentallife:return-to"

const EXCLUDED_PREFIXES = ["/login", "/invite", "/reset-password", "/request-access"]

export function safeReturnPath(path: string): string | null {
  // Reject backslashes anywhere and encoded leading slashes: URL
  // parsers treat /\evil.com as https://evil.com (host change), so any
  // backslash breaks the same-origin contract this boundary owns.
  if (path.includes("\\")) return null
  const afterSlashes = path.replace(/^\/+/, "").toLowerCase()
  if (afterSlashes.startsWith("%2f") || afterSlashes.startsWith("%5c")) {
    return null
  }
  if (!/^\/(?!\/)[^\s]*$/.test(path)) return null
  if (EXCLUDED_PREFIXES.some((p) => path.startsWith(p))) return null
  return path
}

export function captureReturnTo(path: string): boolean {
  const safe = safeReturnPath(path)
  if (!safe) return false
  try {
    sessionStorage.setItem(RETURN_TO_KEY, safe)
    return true
  } catch {
    // Storage unavailable (private mode): fall back to landing page.
    return false
  }
}

export function consumeReturnTo(): string | null {
  try {
    const value = sessionStorage.getItem(RETURN_TO_KEY)
    sessionStorage.removeItem(RETURN_TO_KEY)
    if (!value || safeReturnPath(value) !== value) return null
    return value
  } catch {
    return null
  }
}
