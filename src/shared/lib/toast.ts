import { toast } from "sonner"
import { haptic } from "./haptics"

/**
 * Unified toast feedback (Phase 11.3).
 * - Dedupe: identical kind+message within 4 s updates the existing toast
 *   instead of stacking new ones (prevents toast storms on flaky networks).
 * - Operation updates: pass an explicit `id` to update one operation's toast
 *   through pending → success/error instead of stacking.
 * - Durations: success 4 s, warning 6 s, error persistent until dismissed
 *   (actionable errors stay for recovery).
 * - Haptics: redundant confirmation only, capability-gated in haptics.ts.
 * Field-level and persistent problems belong inline in the UI, not here.
 */

// While the route guard suspends the workspace for reauthentication
// (data-reauth-suspended marker), toasts stay suppressed: background
// completions behind the overlay must not flash transient feedback the
// returning user never sees. State changes themselves remain visible
// on resume; only the transient announcement is skipped.
function isSuspended(): boolean {
  return (
    typeof document !== "undefined" &&
    document.querySelector("[data-reauth-suspended]") !== null
  )
}

type NotifyOptions = {
  id?: string | number
  description?: string
  duration?: number
  action?: { label: string; onClick: () => void }
}

const DEDUPE_WINDOW_MS = 4000
const recent = new Map<string, { id: string | number; at: number }>()
let counter = 0

function resolveId(kind: string, message: string, explicitId?: string | number) {
  if (explicitId !== undefined) return explicitId
  const key = `${kind}:${message}`
  const now = Date.now()
  const prev = recent.get(key)
  if (prev && now - prev.at < DEDUPE_WINDOW_MS) {
    prev.at = now
    return prev.id
  }
  if (recent.size > 50) recent.clear()
  const id = `${kind}-${++counter}`
  recent.set(key, { id, at: now })
  return id
}

export function notifySuccess(message: string, options?: NotifyOptions) {
  if (isSuspended()) return undefined
  haptic("confirm")
  return toast.success(message, {
    id: resolveId("success", message, options?.id),
    duration: options?.duration ?? 4000,
    description: options?.description,
    action: options?.action ?? {
      label: "Dismiss",
      onClick: () => {},
    },
  })
}

export function notifyError(message: string, options?: NotifyOptions) {
  if (isSuspended()) return undefined
  haptic("error")
  return toast.error(message, {
    id: resolveId("error", message, options?.id),
    duration: Infinity,
    description: options?.description,
    action: options?.action ?? {
      label: "Dismiss",
      onClick: () => {},
    },
  })
}

/** For outcomes that completed but left recoverable cleanup behind. */
export function notifyWarning(message: string, options?: NotifyOptions) {
  if (isSuspended()) return undefined
  haptic("warning")
  return toast.warning(message, {
    id: resolveId("warning", message, options?.id),
    duration: 6000,
    description: options?.description,
    action: options?.action ?? {
      label: "Dismiss",
      onClick: () => {},
    },
  })
}

export function notifyInfo(message: string, options?: NotifyOptions) {
  if (isSuspended()) return undefined
  return toast.info(message, {
    id: resolveId("info", message, options?.id),
    duration: 5000,
    description: options?.description,
    action: options?.action ?? {
      label: "Dismiss",
      onClick: () => {},
    },
  })
}

/** Dismiss a tracked operation toast (explicit-id calls). */
export function dismissToast(id: string | number) {
  toast.dismiss(id)
}
