import * as React from "react"
import { ChevronLeft } from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"
import { cn } from "@/shared/lib/utils"

/**
 * Full-screen first-run shell ("The day assembles itself" direction):
 * a dedicated surface in production DialogContent grammar (rounded-lg
 * border bg-surface p-6 shadow-elev-5, bottom-sheet behaviour below sm)
 * with a brand/progress header and Back / primary footer. This is a
 * page, not a modal, so there is no focus trap; focus moves to the
 * chapter heading on every step change, whose aria-label announces
 * "Step X of N: <headline>" (single channel — no live region), where
 * N is the frozen scene count for this mount (6, or 7 with passkey).
 */
export interface OnboardingLayoutProps {
  /** Zero-based chapter index, 0..totalScenes-1. */
  step: number
  /**
   * Total scenes in the frozen variant for this mount. `0` while the
   * passkey-eligibility snapshot is unresolved: the denominator (and
   * step number) stay hidden so a wrong "of N" never flashes.
   */
  totalScenes: number
  /**
   * Last navigation direction, driving the chapter slide direction
   * (forward from the right, backward from the left). Defaults to
   * forward for the initial mount / direct step changes.
   */
  direction?: "forward" | "backward"
  /**
   * Headline text for the polite announcement. When omitted (lazy
   * demo/personalize chapters whose copy lives in those components),
   * the announcement is completed from the mounted chapter heading.
   */
  announcementTitle?: string
  onBack?: () => void
  onContinue?: () => void
  continueLabel?: string
  onSkip?: () => void
  /**
   * Escape = Skip tour on every chapter — including demo chapters —
   * EXCEPT while a demo drag is actually active: the drag demo marks
   * its root with data-onboarding-drag-active="true" then, and that
   * Escape belongs to the demo (it cancels the drag). The header
   * Skip button always remains as a backstop.
   */
  skipOnEscape?: boolean
  children: React.ReactNode
}

const HEADING_FOCUS_RETRY_MS = [0, 50, 120, 250, 400, 650, 1000, 1600, 2400, 3400] as const

function userAlreadyInteracted(): boolean {
  const active = document.activeElement
  if (!active || active === document.body) return false
  if (active.hasAttribute("data-onboarding-heading")) return false
  return Boolean(
    active.closest(
      "button, a, input, select, textarea, [contenteditable='true'], [tabindex]",
    ),
  )
}

export function OnboardingLayout({
  step,
  totalScenes,
  direction = "forward",
  announcementTitle,
  onBack,
  onContinue,
  continueLabel = "Continue",
  onSkip,
  skipOnEscape = true,
  children,
}: OnboardingLayoutProps) {
  const contentRef = React.useRef<HTMLDivElement | null>(null)
  const stepNumber = step + 1
  const hasTotal = totalScenes > 0
  const isCompletion = hasTotal && step >= totalScenes - 1
  const showSkip = !isCompletion && Boolean(onSkip)
  const showBack = step > 0 && Boolean(onBack)

  // Single announcement channel (A2): focus moves to the chapter
  // heading and the heading's aria-label carries "Step X of N:
  // <title>", set imperatively before focus. There is deliberately
  // NO separate live region — announcing via role="status" in the
  // same commit made screen readers speak the step twice. Known
  // titles come from the page; lazy chapters are read from their
  // mounted heading so the copy stays owned by the chapter.
  //
  // Move focus to the chapter heading on step change. Lazy chapters
  // may mount a beat later (slow chunk), so retry for a few seconds
  // — but never steal focus from a control the user has already
  // reached (Back/Skip/Continue and chapter controls are unaffected:
  // the guard returns before touching focus or the aria-label).
  React.useEffect(() => {
    let cancelled = false
    const timers: number[] = []
    const focusHeading = (): boolean => {
      if (cancelled || userAlreadyInteracted()) return true
      const root = contentRef.current
      if (!root) return false
      const heading =
        root.querySelector<HTMLElement>("[data-onboarding-heading]") ??
        root.querySelector<HTMLElement>("h1, h2")
      if (!heading) return false
      const text =
        announcementTitle ??
        heading.textContent?.replace(/\s+/g, " ").trim()
      if (text) {
        heading.setAttribute(
          "aria-label",
          hasTotal ? `Step ${stepNumber} of ${totalScenes}: ${text}` : `Step ${stepNumber}: ${text}`,
        )
      }
      // Lazy chapters may render a plain heading; make it a valid
      // programmatic focus target without requiring their edits.
      if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1")
      heading.focus({ preventScroll: false })
      return true
    }
    for (const delay of HEADING_FOCUS_RETRY_MS) {
      timers.push(window.setTimeout(() => { focusHeading() }, delay))
    }
    return () => {
      cancelled = true
      for (const timer of timers) window.clearTimeout(timer)
    }
  }, [step, stepNumber, announcementTitle, totalScenes, hasTotal])

  // Escape skips the tour on ALL chapters (including demo chapters
  // when idle). The one exception: while a demo drag is actually
  // active the demo owns Escape (it cancels the drag) — its root
  // carries data-onboarding-drag-active then. This listener runs on
  // document (before the demo's window handler in bubble order), so
  // it must defer without preventDefault and let the demo handle it.
  // Never skips while editing a field. Header Skip is the backstop.
  React.useEffect(() => {
    if (!skipOnEscape || isCompletion || !onSkip) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return
      const target = event.target as HTMLElement | null
      const field = target?.closest(
        "input, textarea, select, [contenteditable='true']",
      )
      if (field) {
        const isRadio = field instanceof HTMLInputElement && field.type === "radio"
        if (!isRadio) return
      }
      if (contentRef.current?.querySelector('[data-onboarding-drag-active="true"]')) return
      onSkip()
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [skipOnEscape, isCompletion, onSkip])

  return (
    <main className="flex min-h-dvh items-end justify-center bg-background sm:items-center sm:px-4 sm:py-10">
      <div className="flex max-h-[88dvh] w-full max-w-4xl flex-col overflow-y-auto overscroll-contain rounded-lg border border-border-subtle bg-surface p-6 shadow-elev-5 sm:max-h-[calc(100dvh-2rem)] max-sm:rounded-b-none max-sm:rounded-t-2xl max-sm:border-x-0 max-sm:border-b-0">
        <header className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="inline-flex items-center gap-2">
            <img
              src="/brand-assets/logo-no-bg.webp"
              alt=""
              width={32}
              height={32}
              aria-hidden="true"
              className="size-8 shrink-0 rounded-md object-contain"
            />
            <span className="font-heading text-base leading-6 font-semibold tracking-[-0.015em] text-foreground">
              DentalLife
            </span>
          </span>
          <span className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1">
            {/* Visible progress; the full "Step X of N: <title>"
                announcement rides on the focused chapter heading's
                aria-label (see the focus effect — no live region).
                While totalScenes is 0 (snapshot unresolved) the
                denominator is hidden rather than guessed. */}
            {hasTotal ? (
              <span className="text-sm text-text-muted tabular-nums">
                Step {stepNumber} of {totalScenes}
              </span>
            ) : (
              <span aria-hidden="true" className="inline-block h-4 w-16" />
            )}
            {showSkip ? (
              <Button
                type="button"
                variant="ghost"
                className="h-11 px-3 pointer-coarse:min-h-11"
                onClick={onSkip}
              >
                Skip tour
              </Button>
            ) : null}
          </span>
        </header>

        <div ref={contentRef} className="min-h-0 flex-1">
          <div
            key={step}
            className={cn(
              "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-[var(--motion-dialog)] motion-safe:ease-[var(--ease-out)]",
              direction === "backward"
                ? "motion-safe:slide-in-from-left-4"
                : "motion-safe:slide-in-from-right-4",
            )}
          >
            {children}
          </div>
        </div>

        <footer
          className={cn(
            "sticky bottom-0 z-10 -mx-6 -mb-6 mt-6 flex items-center gap-3 border-t border-border bg-surface px-6 pt-4 pb-6",
            "max-sm:pb-[max(1.5rem,env(safe-area-inset-bottom))]",
          )}
        >
          {showBack ? (
            <Button
              type="button"
              variant="ghost"
              className="h-11 px-3 pointer-coarse:min-h-11"
              onClick={onBack}
            >
              <ChevronLeft aria-hidden="true" />
              Back
            </Button>
          ) : (
            <span aria-hidden="true" />
          )}
          {onContinue ? (
            <Button
              type="button"
              variant="primary"
              className="ml-auto h-11 min-h-11 px-5 max-sm:flex-1"
              onClick={onContinue}
            >
              {continueLabel}
            </Button>
          ) : null}
        </footer>
      </div>
    </main>
  )
}
