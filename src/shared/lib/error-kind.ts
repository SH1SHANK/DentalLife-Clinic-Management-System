/**
 * Error-kind classification for the DentalLife error family
 * (Experience Polish). Maps arbitrary thrown values / HTTP statuses /
 * router errors to a small set of user-facing kinds with calm,
 * plain-language copy. Classification is intentionally shallow and
 * safe: it reads only status codes and coarse message patterns, never
 * renders raw messages to users, and never logs clinical context.
 */

export type ErrorKind =
  | "invalid_request"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "rate_limited"
  | "server"
  | "unavailable"
  | "network"
  | "offline"
  | "session_expired"
  | "failed_import"
  | "render"

export interface ClassifiedError {
  kind: ErrorKind
  title: string
  description: string
  /** Stable public-safe code for diagnostics (never raw server text). */
  code: string
  status?: number
}

const COPY: Record<ErrorKind, { title: string; description: string; code: string }> = {
  invalid_request: {
    title: "Something doesn't look right.",
    description: "The request couldn't be completed as sent. Check what you entered and try again.",
    code: "INVALID_REQUEST",
  },
  unauthorized: {
    title: "Let's get you signed in.",
    description: "You need to sign in to view this page.",
    code: "AUTH_REQUIRED",
  },
  forbidden: {
    title: "This area is restricted.",
    description: "Your account doesn't have permission for this area. If you think this is a mistake, contact your clinic administrator.",
    code: "ACCESS_DENIED",
  },
  not_found: {
    title: "Looks like this page took a detour.",
    description: "That page doesn't exist in DentalLife. Your saved work is unaffected.",
    code: "NOT_FOUND",
  },
  conflict: {
    title: "Something changed while you were here.",
    description: "The data was updated by someone else just now. Refresh to see the latest version before continuing.",
    code: "CONFLICT",
  },
  rate_limited: {
    title: "A little too much, a little too quickly.",
    description: "DentalLife is pausing new requests for a moment. Wait a few seconds, then try again.",
    code: "RATE_LIMITED",
  },
  server: {
    title: "Something didn't go as planned.",
    description: "An unexpected error occurred. Your clinical records were not modified by this error.",
    code: "SERVER_ERROR",
  },
  unavailable: {
    title: "DentalLife is temporarily unavailable.",
    description: "The service isn't responding right now. Please try again in a moment.",
    code: "SERVICE_UNAVAILABLE",
  },
  network: {
    title: "We couldn't reach DentalLife.",
    description: "Check your connection and try again. Nothing was sent while the connection was down.",
    code: "NETWORK_ERROR",
  },
  offline: {
    title: "You're currently offline.",
    description: "Reconnect to the internet to continue working. Pages you've already opened stay available.",
    code: "OFFLINE",
  },
  session_expired: {
    title: "Your session has ended.",
    description: "For your security, sign in again to continue. Unsaved changes from the previous screen were not saved.",
    code: "SESSION_EXPIRED",
  },
  failed_import: {
    title: "A newer version may be available.",
    description: "Part of the app couldn't load, usually because an update is waiting. Reload to get the latest version.",
    code: "FAILED_IMPORT",
  },
  render: {
    title: "This part of your workspace couldn't load.",
    description: "An unexpected display error occurred. Your clinical records were not modified. Try again or reload the page.",
    code: "RENDER_ERROR",
  },
}

function statusOf(error: unknown): number | undefined {
  if (!error || typeof error !== "object") return undefined
  const record = error as Record<string, unknown>
  for (const key of ["status", "statusCode", "code"]) {
    const value = record[key]
    if (typeof value === "number" && value >= 100 && value < 600) return value
  }
  const cause = record.cause
  if (cause && typeof cause === "object") return statusOf(cause)
  return undefined
}

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === "string") return error
  if (error && typeof error === "object") {
    const record = error as Record<string, unknown>
    if (typeof record.message === "string") return record.message
    if (typeof record.statusText === "string") return record.statusText
  }
  return ""
}

export function classifyError(
  error: unknown,
  opts: { online?: boolean } = {},
): ClassifiedError {
  const build = (kind: ErrorKind, status?: number): ClassifiedError => ({
    kind,
    title: COPY[kind].title,
    description: COPY[kind].description,
    code: COPY[kind].code,
    status,
  })

  if (opts.online === false) return build("offline")

  const message = messageOf(error)
  const lower = message.toLowerCase()
  const status = statusOf(error)

  if (/failed to fetch dynamically imported module|dynamically imported module|importing a module script failed|chunkloaderror|loading chunk/i.test(message)) {
    return build("failed_import", status)
  }
  if (/jwt expired|session expired|token.*expired|PGRST301/i.test(message) || (status === 401 && /expired/i.test(lower))) {
    return build("session_expired", status)
  }

  if (status !== undefined) {
    if (status === 400) return build("invalid_request", status)
    if (status === 401) return build("unauthorized", status)
    if (status === 403) return build("forbidden", status)
    if (status === 404) return build("not_found", status)
    if (status === 409) return build("conflict", status)
    if (status === 429) return build("rate_limited", status)
    if (status === 502 || status === 503 || status === 504) return build("unavailable", status)
    if (status >= 500) return build("server", status)
    if (status >= 400) return build("invalid_request", status)
  }

  if (/failed to fetch|networkerror|load failed|network request failed/i.test(message)) {
    return build("network", status)
  }
  if (/already exists|duplicate|conflict|23505|stale revision/i.test(message)) {
    return build("conflict", status)
  }
  if (/rate limit|too many requests/i.test(message)) return build("rate_limited", status)
  if (/unauthorized|access denied|forbidden|permission/i.test(message)) return build("unauthorized", status)

  return build("render", status)
}
