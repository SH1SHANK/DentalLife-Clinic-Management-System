import {
  MutationCache,
  QueryCache,
  QueryClient,
} from "@tanstack/react-query"
import { reportRequestOutcome } from "./connectivity.ts"

/**
 * Central server-state client (Phase 11.7).
 *
 * The cache is strictly in-memory: no persistence, no hydration from storage,
 * nothing clinical ever leaves the tab in a durable form. Resource families
 * override the defaults below with their own stale/gc/retry policies via
 * per-query options (see the feature query-keys modules and the policies
 * table in PHASE_11_7_REPORT.md).
 */

function errorStatus(error: unknown): number | null {
  if (!error || typeof error !== "object") return null
  const record = error as Record<string, unknown>
  if (typeof record.status === "number") return record.status
  const context = record.context as Record<string, unknown> | undefined
  if (context && typeof context.status === "number") return context.status
  const code = typeof record.code === "string" ? record.code : ""
  // PostgREST/Auth codes that map to HTTP semantics.
  if (code === "PGRST301" || code === "401") return 401
  if (code === "42501") return 403
  return null
}

/** Permanent definition/auth failures must never be retried automatically. */
export function isNonRetryableError(error: unknown): boolean {
  const status = errorStatus(error)
  if (status !== null) {
    return (
      status === 400 ||
      status === 401 ||
      status === 403 ||
      status === 404 ||
      status === 409 ||
      status === 422
    )
  }
  const message = error instanceof Error ? error.message : ""
  return /\b(401|403|404|409|422)\b/.test(message) && /unauthor|forbidden|not found|conflict|invalid|validation/i.test(message)
}

/** Network-ish failures (including offline TypeErrors) and 5xx/429 retry. */
export function isRetryableError(error: unknown): boolean {
  if (isNonRetryableError(error)) return false
  const status = errorStatus(error)
  if (status !== null) return status === 429 || status >= 500
  if (error instanceof TypeError) return true // fetch failed / offline
  const message = error instanceof Error ? error.message : ""
  return /fetch|network|timeout|timed out|connection|offline|503|502|500|429/i.test(message)
}

function retryAfterMs(error: unknown): number | null {
  if (!error || typeof error !== "object") return null
  const record = error as Record<string, unknown>
  const headers = record.headers as Record<string, string> | undefined
  const retryAfter = headers?.["retry-after"] ?? headers?.["Retry-After"]
  if (retryAfter) {
    const seconds = Number(retryAfter)
    if (Number.isFinite(seconds)) return seconds * 1000
    const date = Date.parse(retryAfter)
    if (Number.isFinite(date)) return Math.max(0, date - Date.now())
  }
  if (typeof record.retryAfter === "number") return record.retryAfter * 1000
  return null
}

/** Bounded exponential backoff with jitter; honors Retry-After when present. */
export function retryDelay(failureCount: number, error: unknown): number {
  const retryAfter = retryAfterMs(error)
  if (retryAfter !== null) return Math.min(retryAfter, 30_000)
  const base = Math.min(200 * 2 ** failureCount, 10_000)
  return Math.round(base / 2 + Math.random() * (base / 2))
}

export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (failureCount >= 2) return false
  return isRetryableError(error)
}

export function createAppQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Conservative global defaults; each family overrides (11.7 §6).
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        retry: shouldRetry,
        retryDelay,
        // Focus refetch storm prevention: only stale-by-family queries
        // refetch on reconnect; focus alone never refetches by default.
        refetchOnWindowFocus: false,
        refetchOnReconnect: true,
        networkMode: "online",
      },
      mutations: {
        // Clinical mutations are never auto-retried: a timed-out write may
        // already have committed. Reconciliation is explicit (11.7 §9).
        retry: 0,
        networkMode: "online",
      },
    },
  })
}

let singleton: QueryClient | undefined

function wireConnectivity(client: QueryClient) {
  const onError = (error: unknown) => {
    const status = (error as { status?: unknown })?.status
    if (status === 401 || /\b401\b/.test(error instanceof Error ? error.message : "")) {
      reportRequestOutcome("auth-expired")
      return
    }
    if (isRetryableError(error)) reportRequestOutcome("network-failure")
  }
  client.getQueryCache().subscribe((event) => {
    if (!("action" in event)) return
    if (event.action.type === "success") reportRequestOutcome("success")
    if (event.action.type === "error") onError(event.action.error)
  })
  client.getMutationCache().subscribe((event) => {
    if (!("action" in event)) return
    if (event.action.type === "success") reportRequestOutcome("success")
    if (event.action.type === "error") onError(event.action.error)
  })
  void QueryCache
  void MutationCache
}

/** App-wide singleton (in-memory only; cleared on identity change). */
export function getAppQueryClient(): QueryClient {
  if (!singleton) {
    singleton = createAppQueryClient()
    wireConnectivity(singleton)
  }
  return singleton
}
