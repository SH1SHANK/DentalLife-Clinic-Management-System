import type { TourStartSource } from "../engine/types.ts"

/**
 * Session-scoped tour-start signal shared between `api/onboarding-state.ts`
 * (replay) and `engine/persistence.ts` / `engine/TourHost.tsx`.
 * Keeps a single in-memory copy alongside sessionStorage so replay and
 * first-run still arm the tab when Web Storage is restricted.
 */
export const TOUR_START_FLAG_KEY = "dentallife:tour-start"
export const TOUR_START_EVENT = "dentallife:tour-start"
export const TOUR_START_TTL_MS = 2 * 60 * 1000

let memoryStart: { source: TourStartSource; at: number } | null = null

export function hasPendingTourStart(): boolean {
  if (memoryStart !== null) return true
  if (typeof window === "undefined") return false
  try {
    return window.sessionStorage.getItem(TOUR_START_FLAG_KEY) !== null
  } catch {
    return false
  }
}

export function requestTourStart(source: TourStartSource): void {
  const value = { source, at: Date.now() }
  memoryStart = value
  try {
    window.sessionStorage.setItem(TOUR_START_FLAG_KEY, JSON.stringify(value))
  } catch {
    // Storage unavailable: the in-memory copy still arms this tab.
  }
  try {
    window.dispatchEvent(new CustomEvent(TOUR_START_EVENT))
  } catch {
    // CustomEvent failure must never break navigation/gates.
  }
}

/**
 * Read-and-clear the start flag: returns the source only when a
 * well-formed, fresh (<2min, not future-dated) value was present.
 * Always clears (storage + memory), even on malformed/expired data.
 */
export function consumeTourStart(): TourStartSource | null {
  let raw: string | null = null
  try {
    raw = window.sessionStorage.getItem(TOUR_START_FLAG_KEY)
  } catch {
    raw = null
  }
  const memory = memoryStart
  memoryStart = null
  try {
    window.sessionStorage.removeItem(TOUR_START_FLAG_KEY)
  } catch {
    // Best effort; the timestamp bound below still fails stale reads.
  }

  let candidate: { source?: unknown; at?: unknown } | null = null
  if (raw !== null) {
    try {
      const parsed: unknown = JSON.parse(raw)
      if (parsed && typeof parsed === "object") {
        candidate = parsed as { source?: unknown; at?: unknown }
      }
    } catch {
      candidate = null
    }
  }
  if (!candidate && memory) candidate = memory
  if (!candidate) return null
  if (candidate.source !== "first_run" && candidate.source !== "replay") return null
  const at = candidate.at
  if (typeof at !== "number" || !Number.isFinite(at)) return null
  const now = Date.now()
  if (at > now || now - at > TOUR_START_TTL_MS) return null
  return candidate.source
}
