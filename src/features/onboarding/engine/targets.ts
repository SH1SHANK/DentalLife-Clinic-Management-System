import { toTargetRect, type TargetRect } from "./types.ts"

/**
 * Bounded lookup for `[data-onboarding-target="<id>"]` elements.
 *
 * Targets mount asynchronously (route content, lazy shell regions),
 * so the wait polls on both rAF and a 100ms interval — whichever
 * fires first — and always settles by the deadline. A `null` result
 * is a normal outcome: the host reveals a centered coachmark rather
 * than hanging the tour.
 */

export function queryTourTarget(id: string): HTMLElement | null {
  if (typeof document === "undefined" || id.trim() === "") return null
  return document.querySelector<HTMLElement>(
    `[data-onboarding-target=${JSON.stringify(id)}]`,
  )
}

/**
 * Visible = laid out in flow (`offsetParent != null`) or fixed
 * positioning (which reports a null offsetParent), not hidden via
 * `visibility: hidden`, with at least one client rect and a non-empty
 * bounding box.
 */
export function isTourTargetVisible(el: HTMLElement): boolean {
  if (el.getClientRects().length === 0) return false
  const rect = el.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return false
  const style = window.getComputedStyle(el)
  if (style.visibility === "hidden" || style.display === "none") return false
  if (el.offsetParent !== null) return true
  return style.position === "fixed"
}

export function findVisibleTourTarget(id: string): HTMLElement | null {
  if (typeof document === "undefined" || id.trim() === "") return null
  const candidates = document.querySelectorAll<HTMLElement>(
    `[data-onboarding-target=${JSON.stringify(id)}]`,
  )
  for (const el of candidates) {
    if (isTourTargetVisible(el)) return el
  }
  return null
}

/** Viewport rect snapshot of a target element (plain copy). */
export function getTargetRect(el: HTMLElement): TargetRect {
  return toTargetRect(el.getBoundingClientRect())
}

export function waitForTarget(
  id: string,
  timeoutMs = 3000,
  signal?: AbortSignal,
): Promise<HTMLElement | null> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return Promise.resolve(null)
  }
  const immediate = findVisibleTourTarget(id)
  if (immediate) return Promise.resolve(immediate)
  if (timeoutMs <= 0) return Promise.resolve(null)

  return new Promise<HTMLElement | null>((resolve) => {
    let settled = false
    let rafId = 0
    const deadline = window.performance.now() + timeoutMs

    const finish = (value: HTMLElement | null) => {
      if (settled) return
      settled = true
      window.clearInterval(intervalId)
      cancelAnimationFrame(rafId)
      signal?.removeEventListener("abort", onAbort)
      resolve(value)
    }
    const onAbort = () => finish(null)

    const check = () => {
      if (settled) return
      const el = findVisibleTourTarget(id)
      if (el) {
        finish(el)
        return
      }
      if (window.performance.now() >= deadline) {
        finish(null)
        return
      }
      rafId = requestAnimationFrame(check)
    }

    const intervalId = window.setInterval(check, 100)
    if (signal) {
      if (signal.aborted) {
        finish(null)
        return
      }
      signal.addEventListener("abort", onAbort, { once: true })
    }
    rafId = requestAnimationFrame(check)
  })
}
