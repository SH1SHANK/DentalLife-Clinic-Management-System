import { getOnboardingState } from "../api/onboarding-state.ts"
import type { TourStartSource } from "./types.ts"

/**
 * Per-user v2 tour persistence (`dentallife:onboarding:v2:<userId>`)
 * plus the session-scoped tour-start flag.
 *
 * Mirrors the v1 marker patterns in `../api/onboarding-state.ts`:
 * everything read back is sanitized (unknown statuses discarded,
 * unknown chapter ids dropped when a known-id set is supplied,
 * duplicates removed), and storage failures fall back to an in-tab
 * memory map keyed by the same storage key so a tour still completes
 * for the tab instead of re-arming on every surface.
 *
 * The persisted value carries no profile/clinical data — status, the
 * current chapter id, and completed chapter ids only.
 */

export type TourPersistStatus = "in_progress" | "done" | "skipped"

export interface TourPersistedState {
  status: TourPersistStatus
  chapterId: string | null
  completed: string[]
}

const STORAGE_PREFIX = "dentallife:onboarding:v2:"
const MAX_COMPLETED_IDS = 32

export function tourStorageKey(userId: string): string {
  return `${STORAGE_PREFIX}${userId}`
}

function normalizeUserId(userId: string | null | undefined): string | null {
  return typeof userId === "string" && userId.trim() !== "" ? userId : null
}

function knownIdSet(
  knownIds?: readonly string[] | ReadonlySet<string>,
): ReadonlySet<string> | null {
  if (!knownIds) return null
  return knownIds instanceof Set ? knownIds : new Set(knownIds)
}

/**
 * Validate an untrusted parsed v2 marker. Returns only
 * `{status, chapterId, completed}` — extra fields are dropped — or
 * `null` when the shape is not a marker this build understands.
 * When `knownIds` is supplied, chapter ids outside the set are
 * dropped; otherwise non-empty string ids survive structurally.
 */
export function sanitizeTourState(
  raw: unknown,
  knownIds?: readonly string[] | ReadonlySet<string>,
): TourPersistedState | null {
  if (!raw || typeof raw !== "object") return null
  const record = raw as Record<string, unknown>
  if (
    record.status !== "in_progress" &&
    record.status !== "done" &&
    record.status !== "skipped"
  ) {
    return null
  }
  const known = knownIdSet(knownIds)
  const rawChapterId =
    typeof record.chapterId === "string" && record.chapterId.trim() !== ""
      ? record.chapterId
      : null
  const chapterId =
    rawChapterId !== null && (!known || known.has(rawChapterId))
      ? rawChapterId
      : null

  const completed: string[] = []
  const seen = new Set<string>()
  if (Array.isArray(record.completed)) {
    for (const value of record.completed) {
      if (typeof value !== "string" || value.trim() === "") continue
      if (known && !known.has(value)) continue
      if (seen.has(value)) continue
      seen.add(value)
      completed.push(value)
      if (completed.length >= MAX_COMPLETED_IDS) break
    }
  }
  return { status: record.status, chapterId, completed }
}

// In-tab fallback when localStorage throws (private mode / quota).
const memoryFallback = new Map<string, TourPersistedState>()

function readRaw(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeRaw(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value)
    memoryFallback.delete(key)
  } catch {
    // Storage unavailable: keep the marker for this tab only.
    try {
      const parsed = sanitizeTourState(JSON.parse(value) as unknown)
      if (parsed) memoryFallback.set(key, parsed)
    } catch {
      // Unparseable by construction here; nothing to keep.
    }
  }
}

function removeRaw(key: string): void {
  memoryFallback.delete(key)
  try {
    window.localStorage.removeItem(key)
  } catch {
    // Storage unavailable: the in-memory removal above still applies.
  }
}

/**
 * Sanitized v2 state for this user, or `null` when none/invalid.
 * Pass the snapshot chapter ids as `knownIds` to drop unknown ids.
 */
export function getTourState(
  userId: string | null | undefined,
  knownIds?: readonly string[] | ReadonlySet<string>,
): TourPersistedState | null {
  const id = normalizeUserId(userId)
  if (!id || typeof window === "undefined") return null
  const key = tourStorageKey(id)
  const raw = readRaw(key)
  if (raw !== null) {
    try {
      return sanitizeTourState(JSON.parse(raw) as unknown, knownIds)
    } catch {
      return null
    }
  }
  const memory = memoryFallback.get(key)
  if (!memory) return null
  // Re-sanitize against the caller's known set (memory entries are
  // stored structurally sanitized, without a chapter universe).
  return knownIds ? sanitizeTourState(memory, knownIds) : memory
}

/** Merge a patch into the stored v2 marker (sanitized) and persist it. */
export function saveTourState(
  userId: string | null | undefined,
  patch: Partial<TourPersistedState>,
): TourPersistedState | null {
  const id = normalizeUserId(userId)
  if (!id || typeof window === "undefined") return null
  const current =
    getTourState(id) ?? ({ status: "in_progress", chapterId: null, completed: [] } as const)
  const next: TourPersistedState = {
    status: patch.status ?? current.status,
    chapterId: patch.chapterId !== undefined ? patch.chapterId : current.chapterId,
    completed: patch.completed ?? current.completed,
  }
  const sanitized = sanitizeTourState(next)
  if (!sanitized) return null
  writeRaw(tourStorageKey(id), JSON.stringify(sanitized))
  return sanitized
}

/**
 * True when the v2 tour is finished (`done`/`skipped`) or the legacy
 * v1 marker says `done`. A v1 `in_progress` marker never counts.
 */
export function isTourCompleted(userId: string | null | undefined): boolean {
  const id = normalizeUserId(userId)
  if (!id) return false
  const v2 = getTourState(id)
  if (v2?.status === "done" || v2?.status === "skipped") return true
  return getOnboardingState(id)?.status === "done"
}

/** Remove the v2 marker for this user (storage + in-tab fallback). */
export function clearTourState(userId: string | null | undefined): void {
  const id = normalizeUserId(userId)
  if (!id || typeof window === "undefined") return
  removeRaw(tourStorageKey(id))
}

/**
 * Session-scoped tour-start flag. The gate (first run) or Profile
 * replay writes it; `TourHost` consumes it on mount. Reads always
 * clear, and only fresh (<2min) values count.
 */
export const TOUR_START_FLAG_KEY = "dentallife:tour-start"
export const TOUR_START_TTL_MS = 2 * 60 * 1000

let memoryStart: { source: TourStartSource; at: number } | null = null

export function requestTourStart(source: TourStartSource): void {
  const value = { source, at: Date.now() }
  memoryStart = value
  try {
    window.sessionStorage.setItem(TOUR_START_FLAG_KEY, JSON.stringify(value))
  } catch {
    // Storage unavailable: the in-memory copy still arms this tab.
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
    // Best effort; the timestamp bound above still fails stale reads.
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
