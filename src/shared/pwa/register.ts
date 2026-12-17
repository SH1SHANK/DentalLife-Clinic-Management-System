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

/**
 * Send SKIP_WAITING to the waiting worker; reload happens on control.
 * Returns false when registration has not run yet (workbox undefined) or
 * the dispatch throws, so callers can fall back instead of silently
 * appearing to do nothing.
 */
export async function applyPwaUpdate(): Promise<boolean> {
  if (!workbox) return false
  try {
    workbox.messageSkipWaiting()
    return true
  } catch {
    return false
  }
}

/** True when a service worker is already waiting (e.g. found by a focus check before listeners attached). */
export async function hasWaitingWorker(): Promise<boolean> {
  try {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return false
    const registration = await navigator.serviceWorker.getRegistration()
    return registration?.waiting != null
  } catch {
    return false
  }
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
  // Reload is deduped by the shared `reloaded` guard across both signals:
  // workbox's "controlling" and the native controllerchange can both fire,
  // and listening to both covers activation the workbox wrapper may miss.
  const reloadOnControl = () => {
    if (reloaded || !hadController) return
    reloaded = true
    window.location.reload()
  }
  workbox.addEventListener("controlling", reloadOnControl)
  navigator.serviceWorker.addEventListener("controllerchange", reloadOnControl)

  workbox
    .register()
    .then((registration) => {
      if (!registration) return
      // A worker may already be waiting (found by an earlier update check
      // before the "waiting" event could fire) — prompt immediately.
      if (registration.waiting) emit({ needRefresh: true })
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
