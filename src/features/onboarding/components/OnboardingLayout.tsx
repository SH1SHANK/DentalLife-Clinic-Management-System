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
 * chapter heading on every step change and the header live region
 * announces "Step X of 6: <headline>".
 */
export interface OnboardingLayoutProps {
  /** Zero-based chapter index, 0..5. */
  step: number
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
   * Escape = Skip tour. Page disables this on interactive demo
   * chapters (they handle Escape themselves and always show Skip).
   */
  skipOnEscape?: boolean
  children: React.ReactNode
}

const HEADING_FOCUS_RETRY_MS = [0, 50, 120, 250, 400, 650, 1000] as const

function userAlreadyInteracted(): boolean {
  const active = document.activeElement
  if (!active || active === document.body) return false
  if (active.hasAttribute("data-onboarding-heading")) return false
  return Boolean(
    active.closest("button, a, input, select, textarea, [contenteditable='true']"),
  )
}

export function OnboardingLayout({
  step,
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
  const isCompletion = step >= 5
  const showSkip = !isCompletion && Boolean(onSkip)
  const showBack = step > 0 && Boolean(onBack)

  // Polite announcement: "Step X of 6: <headline>". Known titles are
  // announced in the same commit as the step change; unknown titles
  // (lazy chapters) are read from the mounted heading so the copy
  // stays owned by the chapter component.
  const [domAnnouncement, setDomAnnouncement] = React.useState("")
  const announcement = announcementTitle
    ? `Step ${stepNumber} of 6: ${announcementTitle}`
    : domAnnouncement

  // Move focus to the chapter heading on step change. Lazy chapters
  // may mount a beat later, so retry briefly — but never steal focus
  // from a control the user has already reached.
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
      // Lazy chapters may render a plain heading; make it a valid
      // programmatic focus target without requiring their edits.
      if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1")
      heading.focus({ preventScroll: false })
      if (!announcementTitle) {
        const text = heading.textContent?.replace(/\s+/g, " ").trim()
        if (text) setDomAnnouncement(`Step ${stepNumber} of 6: ${text}`)
      }
      return true
    }
    for (const delay of HEADING_FOCUS_RETRY_MS) {
      timers.push(window.setTimeout(() => { focusHeading() }, delay))
    }
    // Fallback announcement if no heading ever appears.
    timers.push(
      window.setTimeout(() => {
        if (!cancelled && !announcementTitle) {
          setDomAnnouncement((current) =>
            current.startsWith(`Step ${stepNumber} of 6`)
              ? current
              : `Step ${stepNumber} of 6`,
          )
        }
      }, 1200),
    )
    return () => {
      cancelled = true
      for (const timer of timers) window.clearTimeout(timer)
    }
  }, [step, stepNumber, announcementTitle])

  // Escape skips the tour except on interactive demo chapters (the
  // page disables it there) and never while editing a field.
  React.useEffect(() => {
    if (!skipOnEscape || isCompletion || !onSkip) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return
      const target = event.target as HTMLElement | null
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return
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
            {/* Visible progress; the full "Step X of 6: <headline>"
                announcement is the sr-only live region below. */}
            <span className="text-sm text-text-muted tabular-nums">
              Step {stepNumber} of 6
            </span>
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
          <span className="sr-only" role="status" aria-live="polite">
            {announcement}
          </span>
        </header>

        <div ref={contentRef} className="min-h-0 flex-1">
          <div
            key={step}
            className="motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-[var(--motion-dialog)] motion-safe:ease-[var(--ease-out)]"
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
