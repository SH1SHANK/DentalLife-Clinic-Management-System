/**
 * Per-user passkey adoption prompt policy (localStorage), mirroring
 * the onboarding-state marker: tiny sanitized state, every read
 * re-validated, in-memory fallback when storage throws.
 *
 * State machine: `never` (never prompted/dismissed) → prompt;
 * `snoozed` (dismissed once, re-prompt after 7 days while prompts
 * < 2); `dismissed` (prompts >= 2 at dismissal — never auto-prompt
 * again on this device); `completed` (a passkey was registered).
 */

export type PasskeyAdoptionStatus =
  | "never"
  | "snoozed"
  | "dismissed"
  | "completed"

export interface PasskeyAdoptionState {
  status: PasskeyAdoptionStatus
  at: number
  snoozeUntil?: number
  prompts: number
}

const STORAGE_PREFIX = "dentallife:passkey-adoption:v1:"
const DAY_MS = 24 * 60 * 60 * 1000
export const PASSKEY_SNOOZE_MS = 7 * DAY_MS

export function passkeyAdoptionStorageKey(userId: string): string {
  return `${STORAGE_PREFIX}${userId}`
}

function normalizeUserId(userId: string | null | undefined): string | null {
  return typeof userId === "string" && userId.trim() !== "" ? userId : null
}

// In-tab fallback when localStorage throws (private mode / quota),
// mirroring onboarding-state. Keyed by the same per-user key.
const memoryFallback = new Map<string, PasskeyAdoptionState>()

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
      const parsed = sanitizePasskeyAdoptionState(JSON.parse(value))
      if (parsed) memoryFallback.set(key, parsed)
    } catch {
      // Unparseable by construction here; nothing to keep.
    }
  }
}

/**
 * Validate an untrusted parsed marker. Unknown statuses discard the
 * marker (`null`); numeric fields are clamped/defaulted and extra
 * fields dropped.
 */
export function sanitizePasskeyAdoptionState(
  raw: unknown,
): PasskeyAdoptionState | null {
  if (!raw || typeof raw !== "object") return null
  const record = raw as Record<string, unknown>
  const status = record.status
  if (
    status !== "never" &&
    status !== "snoozed" &&
    status !== "dismissed" &&
    status !== "completed"
  ) {
    return null
  }
  // Bounds: stored values are untrusted input on every read.
  const FAR_FUTURE_MS = 4_102_444_800_000 // 2100-01-01
  const at =
    typeof record.at === "number" && Number.isFinite(record.at)
      ? Math.min(Math.max(0, record.at), FAR_FUTURE_MS)
      : 0
  const prompts =
    typeof record.prompts === "number" && Number.isFinite(record.prompts)
      ? Math.min(999, Math.max(0, Math.floor(record.prompts)))
      : 0
  const snoozeUntil =
    typeof record.snoozeUntil === "number" && Number.isFinite(record.snoozeUntil)
      ? Math.min(Math.max(0, record.snoozeUntil), FAR_FUTURE_MS)
      : undefined
  return {
    status,
    at,
    prompts,
    ...(snoozeUntil !== undefined ? { snoozeUntil } : {}),
  }
}

/** Sanitized adoption state for this user, or `null` when none/invalid. */
export function getPasskeyAdoptionState(
  userId: string | null | undefined,
): PasskeyAdoptionState | null {
  const id = normalizeUserId(userId)
  if (!id || typeof window === "undefined") return null
  const key = passkeyAdoptionStorageKey(id)
  const raw = readRaw(key)
  if (raw !== null) {
    try {
      return sanitizePasskeyAdoptionState(JSON.parse(raw))
    } catch {
      return null
    }
  }
  return memoryFallback.get(key) ?? null
}

function persistState(
  id: string,
  state: PasskeyAdoptionState,
): PasskeyAdoptionState | null {
  const sanitized = sanitizePasskeyAdoptionState(state)
  if (!sanitized) return null
  writeRaw(passkeyAdoptionStorageKey(id), JSON.stringify(sanitized))
  return sanitized
}

/**
 * Whether the adoption prompt may auto-show for this user on this
 * device: never-prompted users always; snoozed users once the snooze
 * has elapsed and fewer than 2 prompts were shown; dismissed and
 * completed users never.
 */
export function shouldPromptPasskey(
  userId: string | null | undefined,
): boolean {
  const id = normalizeUserId(userId)
  if (!id) return false
  const state = getPasskeyAdoptionState(id)
  if (!state) return true
  switch (state.status) {
    case "never":
      return true
    case "snoozed":
      return state.prompts < 2 && Date.now() >= (state.snoozeUntil ?? 0)
    case "dismissed":
    case "completed":
      return false
  }
}

/** Count one shown prompt (status unchanged; completed stays completed). */
export function recordPasskeyPromptShown(
  userId: string | null | undefined,
): PasskeyAdoptionState | null {
  const id = normalizeUserId(userId)
  if (!id || typeof window === "undefined") return null
  const now = Date.now()
  const current = getPasskeyAdoptionState(id)
  const next: PasskeyAdoptionState = current
    ? { ...current, at: now, prompts: current.prompts + 1 }
    : { status: "never", at: now, prompts: 1 }
  return persistState(id, next)
}

/**
 * Record a dismissal: with fewer than 2 prompts shown, snooze for
 * 7 days; at 2+ prompts, dismiss permanently on this device.
 * A completed user is never demoted.
 */
export function recordPasskeyDismissed(
  userId: string | null | undefined,
): PasskeyAdoptionState | null {
  const id = normalizeUserId(userId)
  if (!id || typeof window === "undefined") return null
  const current = getPasskeyAdoptionState(id)
  if (current?.status === "completed") return current
  const now = Date.now()
  const prompts = current?.prompts ?? 0
  const next: PasskeyAdoptionState =
    prompts >= 2
      ? { status: "dismissed", at: now, prompts }
      : {
          status: "snoozed",
          at: now,
          snoozeUntil: now + PASSKEY_SNOOZE_MS,
          prompts,
        }
  return persistState(id, next)
}

/** Record that this user registered a passkey (terminal for prompts). */
export function recordPasskeyCompleted(
  userId: string | null | undefined,
): PasskeyAdoptionState | null {
  const id = normalizeUserId(userId)
  if (!id || typeof window === "undefined") return null
  const current = getPasskeyAdoptionState(id)
  return persistState(id, {
    status: "completed",
    at: Date.now(),
    prompts: current?.prompts ?? 0,
  })
}
