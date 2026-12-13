/**
 * Install experience helpers (Phase 11.6). Capability-aware and honest:
 * - Android/desktop Chromium: capture `beforeinstallprompt`, prompt only
 *   from an explicit user action (Profile card button).
 * - iOS Safari (no install prompt API): instructions only.
 * - Unsupported: no install control is offered.
 * Dismissal preference is non-sensitive and persisted locally (30 days).
 */

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>
}

const DISMISS_KEY = "dentallife.install-dismissed-at"
const DISMISS_DAYS = 30

let deferred: BeforeInstallPromptEvent | null = null
let installed = false
const listeners = new Set<() => void>()

function notify() {
  for (const listener of listeners) listener()
}

export function onInstallAvailabilityChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Call once at startup (App effect). */
export function initInstallCapture(): void {
  if (typeof window === "undefined") return
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault()
    deferred = event as BeforeInstallPromptEvent
    notify()
  })
  window.addEventListener("appinstalled", () => {
    installed = true
    deferred = null
    notify()
  })
}

export function canNativePrompt(): boolean {
  return deferred !== null && !isStandalone()
}

export async function promptInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
  if (!deferred || isStandalone()) return "unavailable"
  const pending = deferred
  deferred = null
  notify()
  await pending.prompt()
  const choice = await pending.userChoice
  if (choice.outcome === "accepted") installed = true
  return choice.outcome
}

/** True when running as an installed app (standalone display mode). */
export function isStandalone(): boolean {
  if (typeof window === "undefined") return false
  if (window.matchMedia?.("(display-mode: standalone)").matches) return true
  const nav = navigator as Navigator & { standalone?: boolean }
  return nav.standalone === true
}

/** Pure platform detection (unit-testable without a browser). */
export function detectPlatform(
  userAgent: string,
  maxTouchPoints: number,
): "ios" | "android" | "desktop" {
  if (/iphone|ipad|ipod/i.test(userAgent)) return "ios"
  if (/android/i.test(userAgent)) return "android"
  // iPadOS 13+ reports as macOS Safari but has multi-touch.
  if (/macintosh/i.test(userAgent) && maxTouchPoints > 1) return "ios"
  return "desktop"
}

export function currentPlatform(): "ios" | "android" | "desktop" {
  if (typeof navigator === "undefined") return "desktop"
  return detectPlatform(navigator.userAgent, navigator.maxTouchPoints ?? 0)
}

export function isInstallDismissed(now = Date.now()): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) ?? 0)
    return at > 0 && now - at < DISMISS_DAYS * 24 * 60 * 60 * 1000
  } catch {
    return false
  }
}

export function dismissInstallPrompt(): void {
  try {
    localStorage.setItem(DISMISS_KEY, String(Date.now()))
  } catch {
    // Non-critical preference.
  }
  notify()
}

export function isInstalled(): boolean {
  return installed || isStandalone()
}
