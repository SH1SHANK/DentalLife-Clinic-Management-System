import { useCallback, useRef, useState } from "react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/shared/ui/primitives/dialog"
import { reportTelemetryEvent } from "@/shared/lib/telemetry-emit"
import { recordPasskeyDismissed } from "../api/passkey-adoption"
import {
  PasskeyAdoptionPanel,
  type PasskeyAdoptionSurface,
  type PasskeyRegistrationPhase,
} from "./PasskeyAdoptionPanel"

type PanelView = "main" | "success"

/** Adoption bookkeeping must never block the sign-in flow or surface raw errors. */
function fireAndForget(fn: () => unknown): void {
  try {
    void Promise.resolve(fn()).catch(() => undefined)
  } catch {
    // Intentionally swallowed: the record call is best-effort telemetry of adoption state.
  }
}

export interface PasskeyAdoptionModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  userId: string
  surface?: PasskeyAdoptionSurface
  onCompleted?: () => void
  onDismissed?: () => void
  onManage?: () => void
}

/**
 * Standalone post-login passkey adoption dialog over PasskeyAdoptionPanel.
 * The panel owns the ceremony and its main/success view; this modal owns
 * dialog chrome, the single DialogTitle/DialogDescription (sr-only mirrors
 * of the panel's visible headline/body, swapped when the panel reports the
 * success view), and close-as-dismiss bookkeeping. Closing while a ceremony
 * is prompting cancels it first via the panel's registered cancel handle.
 * Dismissal/completion reported by the panel suppresses a second
 * close-as-dismiss record when the parent then closes the dialog.
 */
export function PasskeyAdoptionModal({
  open,
  onOpenChange,
  userId,
  surface = "post_login",
  onCompleted,
  onDismissed,
  onManage,
}: PasskeyAdoptionModalProps) {
  const [view, setView] = useState<PanelView>("main")
  // Captured at first render (the gate mounts us only while open,
  // before Radix traps focus) so close can restore it sensibly.
  const returnFocusRef = useRef<HTMLElement | null>(null)
  if (returnFocusRef.current === null && typeof document !== "undefined") {
    returnFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
  }
  const phaseRef = useRef<PasskeyRegistrationPhase>("idle")
  const cancelRegistrationRef = useRef<(() => void) | null>(null)
  const dismissedRef = useRef(false)
  const completedRef = useRef(false)

  const handlePhaseChange = useCallback((phase: PasskeyRegistrationPhase) => {
    phaseRef.current = phase
  }, [])

  const handleViewChange = useCallback((next: PanelView) => {
    setView(next)
  }, [])

  const handlePanelDismissed = useCallback(() => {
    dismissedRef.current = true
    onDismissed?.()
  }, [onDismissed])

  const handlePanelCompleted = useCallback(() => {
    completedRef.current = true
    onCompleted?.()
  }, [onCompleted])

  const handlePanelManage = useCallback(() => {
    completedRef.current = true
    if (onManage) {
      onManage()
    } else {
      onCompleted?.()
    }
  }, [onManage, onCompleted])

  const handleOpenChange = (next: boolean) => {
    if (!next) {
      if (phaseRef.current !== "idle") {
        cancelRegistrationRef.current?.()
      }
      if (!dismissedRef.current && !completedRef.current) {
        dismissedRef.current = true
        fireAndForget(() => recordPasskeyDismissed(userId))
        reportTelemetryEvent("passkey_adoption_dismissed", { surface, action: "close" })
        onDismissed?.()
      }
      setView("main")
    } else {
      dismissedRef.current = false
      completedRef.current = false
      setView("main")
    }
    onOpenChange(next)
  }

  const isSuccess = view === "success"

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        mobileSheet
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          const target = returnFocusRef.current
          if (target?.isConnected) {
            target.focus({ preventScroll: true })
            return
          }
          const heading = document.querySelector<HTMLElement>("h1")
          if (heading) {
            heading.tabIndex = -1
            heading.focus({ preventScroll: true })
          }
        }}
      >
        <DialogTitle className="sr-only">
          {isSuccess ? "You're all set." : "Your device is your key."}
        </DialogTitle>
        <DialogDescription className="sr-only">
          {isSuccess
            ? "Your passkey is ready. Next time you sign in, you can use your device instead of entering a password."
            : "Sign in to DentalLife using your fingerprint, face recognition or device PIN. No password to remember, and no extra steps when your device supports passkeys."}
        </DialogDescription>
        <PasskeyAdoptionPanel
          surface={surface}
          userId={userId}
          variant="modal"
          onCompleted={handlePanelCompleted}
          onDismissed={handlePanelDismissed}
          onManage={handlePanelManage}
          onPhaseChange={handlePhaseChange}
          onViewChange={handleViewChange}
          cancelRegistrationRef={cancelRegistrationRef}
        />
      </DialogContent>
    </Dialog>
  )
}
