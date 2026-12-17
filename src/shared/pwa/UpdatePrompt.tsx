import * as React from "react"
import { RefreshCw } from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"
import {
  requestUpdateReadiness,
  useCriticalOperationState,
} from "@/shared/lib/critical-operations"
import { playConfirmSound } from "@/shared/lib/ui-sounds"
import { applyPwaUpdate, hasWaitingWorker, subscribePwa, type PwaState } from "./register"

/**
 * Controlled update prompt (Phase 11.6, hardened 11.7): appears only when a
 * new version is waiting. Reload is blocked while the centralized
 * critical-operation registry reports work in this tab (unsaved forms,
 * pending clinical mutations, uploads, uncertain outcomes) or in any other
 * open tab/instance. Clicking Update now re-checks readiness across tabs; a
 * known peer that does not answer counts as NOT safe. Update feedback is
 * immediate (pending state before any async work), and the reload itself
 * races a controllerchange wait with a timed fallback so activation that
 * already happened still ends in a reload. Dismissal persists in
 * sessionStorage for 24h (see readDismissalRecord).
 */

const DISMISSED_KEY = "dentallife:update-dismissed-at"
const DISMISS_WINDOW_MS = 24 * 60 * 60 * 1000
const BUSY_DESC_ID = "dentallife-update-prompt-busy"
const RELOAD_WAIT_MS = 3500

interface DismissalRecord {
  at: number
  scriptURL: string | null
}

// Choice: the waiting worker's scriptURL ("/sw.js") is identical across
// versions, so it cannot tell a newer update from the dismissed one; the
// 24h timestamp is the dismissal discriminator. scriptURL is still stored
// (when available) for diagnostics/future use.
function readDismissalRecord(): DismissalRecord | null {
  try {
    if (typeof window === "undefined") return null
    const raw = window.sessionStorage.getItem(DISMISSED_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<DismissalRecord>
    if (typeof parsed.at !== "number") return null
    if (Date.now() - parsed.at >= DISMISS_WINDOW_MS) return null
    return {
      at: parsed.at,
      scriptURL: typeof parsed.scriptURL === "string" ? parsed.scriptURL : null,
    }
  } catch {
    return null
  }
}

/** Resolves on the next controllerchange or after timeoutMs, whichever first. */
function waitForControllerChange(timeoutMs: number): {
  promise: Promise<void>
  cancel: () => void
} {
  let settled = false
  let timer = 0
  let finish: () => void = () => {}
  const promise = new Promise<void>((resolve) => {
    finish = () => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener("controllerchange", finish)
      }
      resolve()
    }
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
      finish()
      return
    }
    timer = window.setTimeout(finish, timeoutMs)
    navigator.serviceWorker.addEventListener("controllerchange", finish, { once: true })
  })
  return { promise, cancel: () => finish() }
}

export function UpdatePrompt() {
  const [state, setState] = React.useState<PwaState>({
    needRefresh: false,
    offlineReady: false,
  })
  const [dismissed, setDismissed] = React.useState(() => readDismissalRecord() !== null)
  const [checking, setChecking] = React.useState(false)
  const [updating, setUpdating] = React.useState(false)
  const [blockedReason, setBlockedReason] = React.useState<string | null>(null)
  const critical = useCriticalOperationState()
  const mountedRef = React.useRef(true)
  const reloadWaitCancelRef = React.useRef<(() => void) | null>(null)

  React.useEffect(() => subscribePwa(setState), [])

  React.useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      reloadWaitCancelRef.current?.()
      reloadWaitCancelRef.current = null
    }
  }, [])

  const locallyBusy = critical.localCount > 0
  const peerBusy = critical.peerCount > 0
  const busy = locallyBusy || peerBusy

  const waitForReload = async () => {
    const wait = waitForControllerChange(RELOAD_WAIT_MS)
    reloadWaitCancelRef.current = wait.cancel
    try {
      await wait.promise
    } finally {
      reloadWaitCancelRef.current = null
    }
  }

  const handleReload = async () => {
    // Visual + audio feedback first, async work second (ux-motion #17).
    playConfirmSound()
    setUpdating(true)
    setChecking(true)
    setBlockedReason(null)
    let reloadTriggered = false
    try {
      const readiness = await requestUpdateReadiness()
      if (!mountedRef.current) return
      if (!readiness.safe) {
        setBlockedReason(
          readiness.localCount > 0
            ? "Finish or discard your current changes first — the update will wait here."
            : "Another open window has work in progress (or is not responding). Close or finish it there first — the update will wait here.",
        )
        return
      }
      const applied = await applyPwaUpdate()
      if (!mountedRef.current) return
      if (applied) {
        reloadTriggered = true
        await waitForReload()
        if (!mountedRef.current) return
        window.location.reload()
        return
      }
      // No workbox yet (registration deferred): message a waiting worker
      // directly if one exists; otherwise reload and let the server/network
      // serve the new shell (the SW fetch handler picks up the new precache
      // on the next load).
      if (await hasWaitingWorker()) {
        try {
          const registration = await navigator.serviceWorker.getRegistration()
          registration?.waiting?.postMessage({ type: "SKIP_WAITING" })
        } catch {
          // Fall through to the timed reload below.
        }
        reloadTriggered = true
        await waitForReload()
        if (!mountedRef.current) return
        window.location.reload()
        return
      }
      reloadTriggered = true
      window.location.reload()
    } catch {
      reloadTriggered = true
      try {
        window.location.reload()
      } catch {
        // Reload itself failed; leave the prompt in its updating state.
      }
    } finally {
      if (!reloadTriggered && mountedRef.current) {
        setChecking(false)
        setUpdating(false)
      }
    }
  }

  const handleDismiss = () => {
    setDismissed(true)
    void (async () => {
      let scriptURL: string | null = null
      try {
        const registration = await navigator.serviceWorker.getRegistration()
        scriptURL = registration?.waiting?.scriptURL ?? null
      } catch {
        scriptURL = null
      }
      try {
        window.sessionStorage.setItem(
          DISMISSED_KEY,
          JSON.stringify({ at: Date.now(), scriptURL }),
        )
      } catch {
        // sessionStorage unavailable: dismissal stays in-memory only.
      }
    })()
  }

  if (!state.needRefresh || dismissed) return null

  const showBusy = busy && !updating
  const bodyText =
    updating || checking
      ? "Updating DentalLife…"
      : (blockedReason ??
        (busy
          ? "Finish or save your current work first — this update will wait right here."
          : "Reload to use the latest version. Your saved work is unaffected."))

  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-[var(--z-update)] mx-auto max-w-sm rounded-2xl border border-(--shell-border) bg-card p-4 shadow-(--shadow-elev-6) motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 motion-safe:zoom-in-95 motion-safe:duration-[var(--motion-dialog)] motion-safe:ease-[var(--ease-out)] min-[42rem]:bottom-6 min-[42rem]:left-auto min-[42rem]:right-6 min-[42rem]:mx-0"
    >
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary-hover">
          <RefreshCw
            aria-hidden="true"
            className={updating ? "size-5 motion-safe:animate-spin" : "size-5"}
          />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">A new version of DentalLife is ready</p>
          <p
            id={BUSY_DESC_ID}
            aria-live={updating ? "polite" : undefined}
            className="mt-1 text-sm text-muted-foreground"
          >
            {bodyText}
          </p>
          {showBusy && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {locallyBusy && (
                <span className="inline-flex items-center rounded-full bg-hover-subtle px-2.5 py-1 text-xs font-medium text-text-muted ring-1 ring-border-standard">
                  Unsaved work in this window
                </span>
              )}
              {peerBusy && (
                <span className="inline-flex items-center rounded-full bg-hover-subtle px-2.5 py-1 text-xs font-medium text-text-muted ring-1 ring-border-standard">
                  Another window is busy
                </span>
              )}
            </div>
          )}
          {updating && (
            <div
              role="progressbar"
              aria-label="Updating DentalLife"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={undefined}
              className="mt-3 h-1.5 overflow-hidden rounded-full bg-primary-soft"
            >
              <div className="h-full w-full origin-left rounded-full bg-primary motion-safe:animate-pulse" />
            </div>
          )}
          <div className="mt-3 flex gap-2">
            <Button
              size="sm"
              loading={checking || updating}
              disabled={showBusy}
              aria-describedby={showBusy ? BUSY_DESC_ID : undefined}
              onClick={() => void handleReload()}
              className="min-h-10 rounded-full px-5"
            >
              {showBusy ? "Finish current work first" : "Update now"}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={checking || updating}
              onClick={handleDismiss}
              className="min-h-10 rounded-full px-5"
            >
              Later
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
