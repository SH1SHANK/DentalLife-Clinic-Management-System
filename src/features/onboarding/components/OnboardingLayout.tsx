import * as React from "react"
import { ChevronLeft } from "lucide-react"
import { motion } from "motion/react"
import { useReducedMotionPreference } from "@/shared/lib/preferences"
import { BrandLogo } from "@/shared/ui/brand"
import { Button } from "@/shared/ui/primitives/button"
import { cn } from "@/shared/lib/utils"

/**
 * Full-screen first-run shell:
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

function LoadingChapter() {
  return (
    <p role="status" className="py-8 text-base text-text-muted">
      Preparing your tour…
    </p>
  )
}

// The Suspense boundary mounts this component with the actual chapter,
// so slow connections never spend a transition on a loading placeholder.
function ChapterContent({
  step,
  totalScenes,
  direction,
  announcementTitle,
  children,
}: OnboardingLayoutProps) {
  const reduced = useReducedMotionPreference()
  const content = React.useRef<HTMLDivElement>(null)
  React.useLayoutEffect(() => {
    const root = content.current
    const heading = root?.querySelector<HTMLElement>("[data-onboarding-heading], h1, h2")
    if (!heading) return
    const title = announcementTitle ?? heading.textContent?.trim()
    if (title) heading.setAttribute("aria-label", `Step ${step + 1} of ${totalScenes}: ${title}`)
    heading.tabIndex = -1
    // Preserve a deliberate move to Skip while a slow chapter was loading.
    if (!document.activeElement?.closest("[data-skip-tour]")) {
      heading.focus({ preventScroll: true })
    }
  }, [announcementTitle, step, totalScenes])

  const offset = direction === "backward" ? -16 : 16
  return (
    <motion.div
      ref={content}
      initial={reduced ? false : { x: offset, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      transition={{ duration: reduced ? 0 : 0.24, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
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
  const reduced = useReducedMotionPreference()
  const stepNumber = step + 1
  const hasTotal = totalScenes > 0
  const isCompletion = hasTotal && step >= totalScenes - 1
  const showSkip = !isCompletion && Boolean(onSkip)
  const showBack = step > 0 && Boolean(onBack)

  React.useLayoutEffect(() => {
    if (contentRef.current) contentRef.current.scrollTop = 0
  }, [step])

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
      <div className="flex max-h-[88dvh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-border-subtle bg-surface p-6 shadow-elev-5 sm:max-h-[calc(100dvh-2rem)] max-sm:rounded-b-none max-sm:rounded-t-2xl max-sm:border-x-0 max-sm:border-b-0">
        <header className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2">
          {step > 0 && !isCompletion && (
            <>
              <BrandLogo variant="emblem" className="size-10 sm:hidden" />
              <BrandLogo variant="compact" className="hidden w-40 sm:block" />
            </>
          )}
          <span className={cn("flex flex-wrap items-center gap-x-3 gap-y-1", step > 0 && !isCompletion ? "ml-auto" : "w-full justify-between")}>
            {/* Visible progress; the full "Step X of N: <title>"
                announcement rides on the focused chapter heading's
                aria-label (see the focus effect — no live region).
                While totalScenes is 0 (snapshot unresolved) the
                denominator is hidden rather than guessed. */}
            {hasTotal ? (
              <span className="text-base font-medium text-foreground tabular-nums">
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
                data-skip-tour=""
                onClick={onSkip}
              >
                Skip tour
              </Button>
            ) : null}
          </span>
          <div aria-hidden="true" className="h-1.5 w-full overflow-hidden bg-surface-high">
            {hasTotal && (
              <motion.div
                className="h-full origin-left bg-primary"
                initial={false}
                animate={{ scaleX: Math.min(1, stepNumber / totalScenes) }}
                transition={{ duration: reduced ? 0 : 0.24, ease: "easeOut" }}
              />
            )}
          </div>
        </header>

        <div ref={contentRef} className="-mx-1 min-h-0 flex-auto overflow-x-hidden overflow-y-auto overscroll-contain px-1 pb-1">
          <React.Suspense key={step} fallback={<LoadingChapter />}>
            {children ? (
              <ChapterContent
                step={step}
                totalScenes={totalScenes}
                direction={direction}
                announcementTitle={announcementTitle}
              >
                {children}
              </ChapterContent>
            ) : (
              <LoadingChapter />
            )}
          </React.Suspense>
        </div>

        <footer
          className={cn(
            "shrink-0 -mx-6 -mb-6 mt-4 flex items-center gap-3 border-t border-border bg-surface px-6 pt-4 pb-6",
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
