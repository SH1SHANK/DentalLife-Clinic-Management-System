import { supabase } from "../../../infrastructure/supabase/client.ts"
import {
  sanitizeOnboardingState,
  sanitizeOnboardingStep,
  type OnboardingState,
} from "../model/onboarding.ts"

export { ONBOARDING_CUTOFF } from "../model/onboarding.ts"
export type { OnboardingState, OnboardingStatus } from "../model/onboarding.ts"
export {
  isAutoEligibleForOnboarding,
  sanitizeOnboardingState,
} from "../model/onboarding.ts"

/**
 * Per-user onboarding marker persistence (localStorage) plus the
 * just-accepted session flag and the `joined_at` eligibility fetch.
 *
 * Everything read back from storage is sanitized before use, and the
 * eligibility fetch selects only `joined_at`, scoped to the caller's
 * own user id, failing closed (null) on any error or missing config.
 */

const STORAGE_PREFIX = "dentallife:onboarding:v1:"
export const JUST_ACCEPTED_STORAGE_KEY = "dentallife:onboarding-just-accepted"

export function onboardingStorageKey(userId: string): string {
  return `${STORAGE_PREFIX}${userId}`
}

function normalizeUserId(userId: string | null | undefined): string | null {
  return typeof userId === "string" && userId.trim() !== "" ? userId : null
}

// In-tab fallback when localStorage throws (private mode / quota): the
// tour still completes for this tab instead of re-arming on every
// landing surface. Never shared across users — keyed by the same key.
const memoryFallback = new Map<string, OnboardingState>()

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
      memoryFallback.set(key, sanitizeOnboardingState(JSON.parse(value)) as OnboardingState)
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

/** Sanitized marker for this user, or `null` when none/invalid. */
export function getOnboardingState(
  userId: string | null | undefined,
): OnboardingState | null {
  const id = normalizeUserId(userId)
  if (!id || typeof window === "undefined") return null
  const key = onboardingStorageKey(id)
  const raw = readRaw(key)
  if (raw !== null) {
    try {
      return sanitizeOnboardingState(JSON.parse(raw))
    } catch {
      return null
    }
  }
  return memoryFallback.get(key) ?? null
}

/** Merge a patch into the stored marker (sanitized) and persist it. */
export function setOnboardingState(
  userId: string | null | undefined,
  patch: Partial<OnboardingState>,
): OnboardingState | null {
  const id = normalizeUserId(userId)
  if (!id || typeof window === "undefined") return null
  const current = getOnboardingState(id) ?? { status: "in_progress" as const, step: 0 }
  const next: OnboardingState = {
    status: patch.status ?? current.status,
    step: sanitizeOnboardingStep(patch.step ?? current.step),
  }
  const sanitized = sanitizeOnboardingState(next)
  if (!sanitized) return null
  writeRaw(onboardingStorageKey(id), JSON.stringify(sanitized))
  return sanitized
}

/** Mark the tour finished on this device (step preserved for resume UIs). */
export function completeOnboarding(
  userId: string | null | undefined,
): OnboardingState | null {
  return setOnboardingState(userId, { status: "done" })
}

/**
 * Replay entry point: re-arm the tour at step 0. Deliberately touches
 * only this marker — never workspace preferences.
 */
export function resetOnboarding(
  userId: string | null | undefined,
): OnboardingState | null {
  const id = normalizeUserId(userId)
  if (!id || typeof window === "undefined") return null
  removeRaw(onboardingStorageKey(id))
  return setOnboardingState(id, { status: "in_progress", step: 0 })
}

/**
 * Replay entry point for the interactive tour: re-arm the legacy v1
 * marker (so the gate's eligibility re-reads stay consistent) and
 * write a replay-sourced tour-start flag. Navigation to the user's
 * landing path is the caller's job.
 *
 * The flag write mirrors the canonical writer in
 * `../engine/persistence.ts` (`requestTourStart`): this api module
 * cannot import the engine (the engine imports `getOnboardingState`
 * from here), so the `{ source, at }` sessionStorage payload is
 * written directly. TourHost clears the v2 marker itself when it
 * consumes a replay flag.
 */
export function requestTourReplay(userId?: string | null): void {
  if (userId) resetOnboarding(userId)
  try {
    window.sessionStorage.setItem(
      "dentallife:tour-start",
      JSON.stringify({ source: "replay", at: Date.now() }),
    )
  } catch {
    // Storage unavailable: the tour simply does not auto-start.
  }
}

/**
 * Record, in tab-scoped session storage, that this user just accepted a
 * clinic invitation. Set by InviteAcceptPage at its navigate-to-Today
 * point; consumed (and cleared) by the onboarding gate on read.
 */
/** Login-shared-tab flag lifetime: reads after this age clear + fail. */
export const JUST_ACCEPTED_TTL_MS = 10 * 60 * 1000

export function markOnboardingJustAccepted(userId: string | null | undefined): void {
  const id = normalizeUserId(userId)
  if (!id) return
  try {
    window.sessionStorage.setItem(
      JUST_ACCEPTED_STORAGE_KEY,
      JSON.stringify({ userId: id, at: Date.now() }),
    )
  } catch {
    // Storage unavailable: joined_at eligibility still applies.
  }
}

/**
 * Parse the just-accepted flag against a user id without side
 * effects. `match` = names this user and is fresh; `mismatch` =
 * names someone else (left untouched); `expired` = stale/future/
 * malformed (safe to clear); `absent` = nothing stored. Legacy
 * plain-userId values (pre-TTL builds, same tab) parse as match/
 * mismatch with no timestamp.
 */
type JustAcceptedRead = "match" | "mismatch" | "expired" | "absent"

function readJustAcceptedFlag(raw: string | null, id: string): JustAcceptedRead {
  if (raw === null) return "absent"
  type JustAcceptedFlag = { userId?: unknown; at?: unknown }
  let parsed: JustAcceptedFlag | null = null
  try {
    const value: unknown = JSON.parse(raw)
    if (value && typeof value === "object") parsed = value as JustAcceptedFlag
  } catch {
    // Legacy plain-userId format below.
  }
  if (!parsed) {
    let legacyId = raw
    try {
      const value: unknown = JSON.parse(raw)
      if (typeof value === "string") legacyId = value
    } catch {
      // Plain (non-JSON) legacy text: compare as-is.
    }
    return legacyId === id ? "match" : "mismatch"
  }
  const flaggedUserId = typeof parsed.userId === "string" ? parsed.userId : null
  const flaggedAt =
    typeof parsed.at === "number" && Number.isFinite(parsed.at) ? parsed.at : null
  if (!flaggedUserId || flaggedAt === null) return "expired"
  if (flaggedAt > Date.now() || Date.now() - flaggedAt > JUST_ACCEPTED_TTL_MS) {
    return "expired"
  }
  return flaggedUserId === id ? "match" : "mismatch"
}

function readRawJustAcceptedFlag(): string | null {
  try {
    return window.sessionStorage.getItem(JUST_ACCEPTED_STORAGE_KEY)
  } catch {
    return null
  }
}

function clearJustAcceptedFlag(): void {
  try {
    window.sessionStorage.removeItem(JUST_ACCEPTED_STORAGE_KEY)
  } catch {
    // Best effort; a stale flag also expires by timestamp.
  }
}

/**
 * Non-destructive read: true when a fresh flag names this user. The
 * gate peeks during eligibility evaluation and only consumes once
 * it actually applies a decision, so a cancelled evaluation (e.g.
 * StrictMode's development double-effect) cannot eat the flag.
 */
export function peekOnboardingJustAccepted(
  userId: string | null | undefined,
): boolean {
  const id = normalizeUserId(userId)
  if (!id) return false
  return readJustAcceptedFlag(readRawJustAcceptedFlag(), id) === "match"
}

/**
 * Read-and-clear the just-accepted flag: true only when it names
 * this user and is fresh. A read for a DIFFERENT user returns false
 * WITHOUT clearing, so user B's gate evaluation on a shared tab
 * cannot destroy user A's pending flag; the matching user's own
 * read still consumes it (fires at most once, even when the marker
 * turns out to be `done`). Expired values are cleared.
 */
export function consumeOnboardingJustAccepted(
  userId: string | null | undefined,
): boolean {
  const id = normalizeUserId(userId)
  if (!id) return false
  const raw = readRawJustAcceptedFlag()
  if (raw === null) return false
  const read = readJustAcceptedFlag(raw, id)
  if (read === "match") {
    clearJustAcceptedFlag()
    return true
  }
  if (read === "expired") clearJustAcceptedFlag()
  return false
}

// joined_at is immutable for a membership, so a resolved value may be
// cached per user for the tab lifetime. Failures are not cached.
const joinedAtCache = new Map<string, string>()

/**
 * The caller's own `staff.joined_at`, or `null` when unconfigured,
 * missing, or the query fails (fail closed: never auto-show).
 */
export async function getJoinedAt(
  userId: string | null | undefined,
): Promise<string | null> {
  const id = normalizeUserId(userId)
  if (!id || !supabase) return null
  const cached = joinedAtCache.get(id)
  if (cached) return cached
  const { data, error } = await supabase
    .from("staff")
    .select("joined_at")
    .eq("id", id)
    .maybeSingle()
  if (error || !data?.joined_at) return null
  joinedAtCache.set(id, data.joined_at)
  return data.joined_at
}
