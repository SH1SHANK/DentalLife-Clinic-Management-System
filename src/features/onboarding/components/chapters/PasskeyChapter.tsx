import * as React from "react"
import { useNavigate } from "react-router"
import { Check, KeyRound } from "lucide-react"
import { PasskeyAdoptionPanel, recordPasskeyDismissed } from "@/features/auth"
import { Button } from "@/shared/ui/primitives/button"

/**
 * Onboarding passkey scene (only in the 7-scene snapshot variant).
 *
 * The panel owns the registration actions; this chapter owns the
 * scene heading (which the layout reads for its "Step X of N: …"
 * announcement) and the settled guard. Once the panel completes or
 * is dismissed, the chapter replaces the panel with a compact inert
 * summary so returning here via Back never re-prompts registration.
 * The guard lives here as local state; the page additionally mirrors
 * the settled outcome (via the optional props below) because this
 * chapter unmounts on advance — local state alone would be lost on
 * a Back remount within the same page mount.
 */
export type PasskeyChapterOutcome = "completed" | "dismissed"

export interface PasskeyChapterProps {
  userId: string
  onAdvance: () => void
  /** Outcome already settled earlier in this page mount, if any. */
  settledOutcome?: PasskeyChapterOutcome | null
  /** Reports a fresh settle so the page can survive this chapter unmounting. */
  onSettled?: (outcome: PasskeyChapterOutcome) => void
}

export function PasskeyChapter({
  userId,
  onAdvance,
  settledOutcome = null,
  onSettled,
}: PasskeyChapterProps) {
  const [localOutcome, setLocalOutcome] = React.useState<PasskeyChapterOutcome | null>(null)
  const advanceCalledRef = React.useRef(false)
  const outcome = localOutcome ?? settledOutcome
  const isSettled = outcome !== null
  const settledRef = React.useRef(isSettled)
  settledRef.current = isSettled
  const navigate = useNavigate()

  // Leaving the scene unsettled (Back/Skip/Escape) still counts as a
  // deferral for prompt policy, even though no panel button ran.
  React.useEffect(() => {
    return () => {
      if (!settledRef.current) {
        try {
          recordPasskeyDismissed(userId)
        } catch {
          // Best-effort bookkeeping only.
        }
      }
    }
    // userId is frozen for this chapter mount (page snapshots it).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const settle = React.useCallback(
    (next: PasskeyChapterOutcome) => {
      if (advanceCalledRef.current) return
      advanceCalledRef.current = true
      setLocalOutcome(next)
      onSettled?.(next)
      onAdvance()
    },
    [onAdvance, onSettled],
  )

  const handleCompleted = React.useCallback(() => settle("completed"), [settle])
  const handleDismissed = React.useCallback(() => settle("dismissed"), [settle])

  const handleContinue = React.useCallback(() => {
    if (advanceCalledRef.current) return
    advanceCalledRef.current = true
    onAdvance()
  }, [onAdvance])

  return (
    <div className="flex flex-col gap-4 pt-6">
      <div className="min-w-0">
        {/* Screen-reader-only: the panel renders the visible headline
            ("Your device is your key."); this heading exists for the
            layout's step announcement + focus management. */}
        <h2 data-onboarding-heading tabIndex={-1} className="sr-only">
          Use your device to sign in
        </h2>
      </div>

      {isSettled ? (
        <div className="rounded-xl border border-border bg-surface-low p-5">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-success-soft text-success-text">
              {outcome === "completed" ? (
                <Check aria-hidden="true" className="size-5" />
              ) : (
                <KeyRound aria-hidden="true" className="size-5" />
              )}
            </span>
            <div className="min-w-0">
              <h3 className="font-heading text-base leading-6 font-semibold tracking-[-0.015em] text-foreground">
                {outcome === "completed" ? "Passkey ready" : "Passkey not added"}
              </h3>
              <p className="mt-1 text-sm leading-relaxed text-text-muted">
                You can add one anytime in Settings → Security
              </p>
            </div>
          </div>
          <div className="mt-4">
            <Button
              type="button"
              variant="primary"
              className="h-11 min-h-11 px-5 pointer-coarse:min-h-11"
              onClick={handleContinue}
            >
              Continue
            </Button>
          </div>
        </div>
      ) : (
        <PasskeyAdoptionPanel
          surface="onboarding"
          variant="scene"
          userId={userId}
          onCompleted={handleCompleted}
          onDismissed={handleDismissed}
          onManage={() => void navigate("/profile?tab=security")}
        />
      )}
    </div>
  )
}
