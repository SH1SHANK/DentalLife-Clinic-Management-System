/**
 * Capability-aware haptic feedback (Phase 11.3).
 *
 * Semantics: haptics are redundant confirmation only — every haptic pairs
 * with a visible state change, never stands alone, and never fires on
 * typing or passive navigation. Delivery is best-effort: `navigator.vibrate`
 * exists on Android Chromium; iOS Safari and desktop have no Vibration API,
 * where this is a silent no-op (never claimed as delivered).
 */

export type HapticKind = "selection" | "confirm" | "warning" | "error"

const PATTERNS: Record<HapticKind, number | number[]> = {
  selection: 8,
  confirm: 14,
  warning: 20,
  error: [28, 45, 28],
}

const PREF_KEY = "dentallife.haptics-enabled"
const MIN_INTERVAL_MS = 60

let lastFiredAt = 0

export function hapticsSupported(): boolean {
  return (
    typeof navigator !== "undefined" &&
    typeof navigator.vibrate === "function"
  )
}

export function isHapticsEnabled(): boolean {
  try {
    return localStorage.getItem(PREF_KEY) !== "off"
  } catch {
    return true
  }
}

export function setHapticsEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(PREF_KEY, enabled ? "on" : "off")
  } catch {
    // Storage unavailable (private mode): preference simply does not persist.
  }
}

/** Fire a haptic pulse if supported, enabled, and outside the rate limit. */
export function haptic(kind: HapticKind): boolean {
  if (!hapticsSupported() || !isHapticsEnabled()) return false
  const now = Date.now()
  if (now - lastFiredAt < MIN_INTERVAL_MS) return false
  lastFiredAt = now
  try {
    return navigator.vibrate(PATTERNS[kind]) !== false
  } catch {
    return false
  }
}
