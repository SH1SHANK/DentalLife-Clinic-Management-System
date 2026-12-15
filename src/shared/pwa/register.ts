import { Workbox } from "workbox-window"

/**
 * Service-worker registration + controlled update lifecycle (Phase 11.6).
 * `prompt` strategy: a waiting worker NEVER activates on its own; the
 * UpdatePrompt UI owns the decision (and defers while clinical work is
 * unsaved). Reload-on-control is guarded to fire once per tab and only
 * when this tab was already controlled (i.e. a real update, not first
 * install), so multiple tabs/instances cannot loop.
 */

export interface PwaState {
  needRefresh: boolean
  offlineReady: boolean
}

type Listener = (state: PwaState) => void

const listeners = new Set<Listener>()
let state: PwaState = { needRefresh: false, offlineReady: false }
let workbox: Workbox | undefined
let reloaded = false

function emit(next: Partial<PwaState>) {
  state = { ...state, ...next }
  for (const listener of listeners) listener(state)
}

export function subscribePwa(listener: Listener): () => void {
  listeners.add(listener)
  listener(state)
  return () => listeners.delete(listener)
}

export function getPwaState(): PwaState {
  return state
}

/** Send SKIP_WAITING to the waiting worker; reload happens on control. */
export async function applyPwaUpdate(): Promise<void> {
  if (!workbox) return
  await workbox.messageSkipWaiting()
}

export function initPwa(): void {
  if (import.meta.env.DEV) return
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return

  // Defer registration until after load + idle time so the precache
  // install never competes with first-paint bandwidth. Update checks
  // on focus (below) keep later deploys current regardless.
  const schedule =
    "requestIdleCallback" in window
      ? () =>
          window.requestIdleCallback(() => registerWorker(), { timeout: 4000 })
      : () => window.setTimeout(registerWorker, 2000)
  if (document.readyState === "complete") schedule()
  else window.addEventListener("load", schedule, { once: true })
}

function registerWorker(): void {

  const hadController = Boolean(navigator.serviceWorker.controller)
  workbox = new Workbox("/sw.js")

  workbox.addEventListener("waiting", () => emit({ needRefresh: true }))
  workbox.addEventListener("installed", (event) => {
    if (!event.isUpdate) emit({ offlineReady: true })
  })
  workbox.addEventListener("controlling", () => {
    if (reloaded || !hadController) return
    reloaded = true
    window.location.reload()
  })

  workbox
    .register()
    .then((registration) => {
      if (!registration) return
      // Check for updates on focus/visibility return — no polling timers.
      const check = () => {
        if (document.visibilityState === "visible") {
          registration.update().catch(() => {})
        }
      }
      document.addEventListener("visibilitychange", check)
      window.addEventListener("focus", check)
    })
    .catch((error: unknown) => {
      // A failed registration must never break the app; the shell keeps
      // working online. Connectivity UX itself is Phase 11.7.
      console.warn("Service worker registration failed", error)
    })
}
