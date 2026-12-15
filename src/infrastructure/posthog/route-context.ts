/**
 * Privacy-safe telemetry context derived from the browser: the
 * normalized route template (never a raw path) and a coarse device
 * category. Raw URLs — including patient/record ids and query
 * strings — must never leave the client (docs/POSTHOG.md).
 */

/**
 * Route templates mirroring src/app/router.tsx. Dynamic segments
 * (`:id`) match any single path segment; the matched template is
 * what gets sent, so record ids never appear in telemetry.
 */
const ROUTE_PATTERNS: readonly string[] = [
  "/",
  "/home",
  "/privacy",
  "/terms",
  "/invite/accept",
  "/welcome",
  "/today",
  "/overview",
  "/patients",
  "/patients/new",
  "/patients/:id",
  "/patients/:id/edit",
  "/calendar",
  "/profile",
  "/team",
  "/settings",
  "/login",
  "/reset-password",
]

const UUID_SEGMENT_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const OP_SEGMENT_PATTERN = /^\d{4}-\d{4}$/
const LONG_DIGITS_SEGMENT_PATTERN = /^\d{6,}$/

// Static segments that may pass through verbatim in the fallback.
const KNOWN_STATIC_SEGMENTS: ReadonlySet<string> = new Set(
  ROUTE_PATTERNS.flatMap((pattern) =>
    pattern
      .split("/")
      .filter((segment) => segment !== "" && !segment.startsWith(":")),
  ),
)

function segmentsOf(path: string): string[] {
  return path.split("/").filter((segment) => segment !== "")
}

function matchesPattern(pathSegments: string[], pattern: string): boolean {
  const patternSegments = segmentsOf(pattern)
  if (patternSegments.length !== pathSegments.length) return false
  return patternSegments.every(
    (segment, index) =>
      segment.startsWith(":") || segment === pathSegments[index],
  )
}

/**
 * Map a raw pathname to its route template. Query string and hash
 * are always stripped. Unknown shapes collapse identifier-like
 * segments (UUIDs, OP numbers, long digit runs) to `:id` and any
 * other unseen segment to `:segment`.
 */
export function normalizeTelemetryRoute(pathname: string): string {
  const clean = (pathname.split(/[?#]/)[0] || "/").replace(/\/+$/, "") || "/"
  const pathSegments = segmentsOf(clean)
  for (const pattern of ROUTE_PATTERNS) {
    if (matchesPattern(pathSegments, pattern)) return pattern
  }
  const normalized = pathSegments.map((segment) => {
    if (
      UUID_SEGMENT_PATTERN.test(segment) ||
      OP_SEGMENT_PATTERN.test(segment) ||
      LONG_DIGITS_SEGMENT_PATTERN.test(segment)
    ) {
      return ":id"
    }
    return KNOWN_STATIC_SEGMENTS.has(segment) ? segment : ":segment"
  })
  return `/${normalized.join("/")}`
}

export type TelemetryDeviceCategory = "mobile" | "tablet" | "desktop"

/**
 * Coarse device bucket from viewport width + pointer type. No user
 * agent parsing, no fingerprinting attributes.
 */
export function telemetryDeviceCategory(): TelemetryDeviceCategory {
  if (typeof window === "undefined") return "desktop"
  const width = window.innerWidth
  if (width < 768) return "mobile"
  const coarsePointer =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches
  if (width < 1180 && coarsePointer) return "tablet"
  return "desktop"
}

export interface PageviewState {
  path: string
  at: number
}

/**
 * Suppress duplicate pageviews for the same path fired in quick
 * succession (StrictMode double effects in development, router +
 * manual dispatch overlap). A later genuine return to the same
 * path fires normally.
 */
export function shouldFirePageview(
  last: PageviewState | null,
  path: string,
  now: number,
): boolean {
  if (!last) return true
  return !(last.path === path && now - last.at < 2000)
}

const PUBLIC_ROUTE_TEMPLATES: ReadonlySet<string> = new Set([
  "/",
  "/home",
  "/privacy",
  "/terms",
  "/invite/accept",
  "/login",
  "/reset-password",
])

export type TelemetryRouteClass = "public" | "workspace"

/** Privacy classification for web analytics (docs/POSTHOG.md). */
export function telemetryRouteClass(template: string): TelemetryRouteClass {
  return PUBLIC_ROUTE_TEMPLATES.has(template) ? "public" : "workspace"
}
