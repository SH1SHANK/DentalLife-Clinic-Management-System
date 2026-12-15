import { useEffect, useId, useRef, useState } from "react"
import { Fingerprint, ShieldCheck, Zap } from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"
import { reportTelemetryEvent } from "@/shared/lib/telemetry-emit"
import { cn } from "@/shared/lib/utils"
import {
  recordPasskeyCompleted,
  recordPasskeyDismissed,
  recordPasskeyPromptShown,
} from "../api/passkey-adoption"
import { usePasskeyRegistration } from "../providers/use-passkey-registration"
import { PasskeyIllustration } from "./PasskeyIllustration"

export type PasskeyAdoptionSurface = "onboarding" | "post_login" | "settings"
export type PasskeyRegistrationPhase = ReturnType<typeof usePasskeyRegistration>["phase"]

type PanelView = "main" | "success"

type OutcomeNote =
  | { tone: "status"; message: string }
  | { tone: "alert"; message: string }

const FAILURE_MESSAGES: Record<string, string> = {
  already_exists: "A passkey already exists for this account.",
  too_many: "You've reached the passkey limit for this account.",
  expired: "That took too long. Please try again.",
  disabled: "Passkeys are turned off for this clinic account.",
}

const DEFAULT_FAILURE_MESSAGE = "Passkey creation didn't work. Please try again."

const BENEFITS = [
  { icon: Zap, label: "Sign in in seconds" },
  { icon: ShieldCheck, label: "Stay protected against phishing" },
  { icon: Fingerprint, label: "Use your device's familiar security" },
] as const

/** Adoption bookkeeping must never block the sign-in flow or surface raw errors. */
function fireAndForget(fn: () => unknown): void {
  try {
    void Promise.resolve(fn()).catch(() => undefined)
  } catch {
    // Intentionally swallowed: the record call is best-effort telemetry of adoption state.
  }
}

export interface PasskeyAdoptionPanelProps {
  surface: PasskeyAdoptionSurface
  userId: string
  variant?: "modal" | "scene"
  onCompleted?: () => void
  onDismissed?: () => void
  onManage?: () => void
  /** Internal modal coordination: reports ceremony phase so the modal can cancel on close. */
  onPhaseChange?: (phase: PasskeyRegistrationPhase) => void
  /** Internal modal coordination: reports main/success view so the modal title can track it. */
  onViewChange?: (view: PanelView) => void
  /** Internal modal coordination: receives this panel's cancel() while mounted. */
  cancelRegistrationRef?: { current: (() => void) | null }
}

/**
 * Shared passkey adoption content for the onboarding scene and the post-login
 * modal. Owns the registration ceremony (usePasskeyRegistration), outcome
 * notes, and adoption bookkeeping; chrome (card/dialog) belongs to the caller.
 * In the modal variant the visible headline/body are aria-hidden duplicates of
 * the modal's DialogTitle/DialogDescription, so assistive tech gets exactly
 * one title and description; the scene variant owns a real h2.
 */
export function PasskeyAdoptionPanel({
  surface,
  userId,
  variant = "modal",
  onCompleted,
  onDismissed,
  onManage,
  onPhaseChange,
  onViewChange,
  cancelRegistrationRef,
}: PasskeyAdoptionPanelProps) {
  const { phase, register, cancel } = usePasskeyRegistration(surface)
  const [view, setView] = useState<PanelView>("main")
  const [note, setNote] = useState<OutcomeNote | null>(null)
  const inFlightRef = useRef(false)
  const shownRef = useRef(false)
  const headingId = useId()

  const isModal = variant === "modal"
  const isSuccess = view === "success"
  const pending = phase !== "idle" && !isSuccess
  const illustrationState = isSuccess ? "success" : phase === "idle" ? "idle" : "prompting"

  useEffect(() => {
    if (shownRef.current) return
    shownRef.current = true
    // Policy bookkeeping lives here so every presentation surface
    // (modal, onboarding scene) counts exactly once per mount.
    fireAndForget(() => recordPasskeyPromptShown(userId))
    reportTelemetryEvent("passkey_adoption_prompt_shown", { surface })
  }, [surface, userId])

  useEffect(() => {
    onPhaseChange?.(phase)
  }, [phase, onPhaseChange])

  useEffect(() => {
    onViewChange?.(view)
  }, [view, onViewChange])

  useEffect(() => {
    if (cancelRegistrationRef) {
      cancelRegistrationRef.current = cancel
    }
  })

  const handleCreate = async () => {
    if (phase !== "idle" || inFlightRef.current) return
    inFlightRef.current = true
    setNote(null)
    try {
      const result = await register()
      switch (result.kind) {
        case "success":
          fireAndForget(() => recordPasskeyCompleted(userId))
          setView("success")
          break
        case "cancelled":
          setNote({
            tone: "status",
            message: "No problem — you can do this anytime in Settings.",
          })
          break
        case "unsupported":
          setNote({
            tone: "status",
            message: "Passkeys aren't supported on this device/browser yet.",
          })
          break
        case "failed":
          // in_progress = a duplicate submit the guard already
          // swallows; never surface it as an alert.
          if (result.errorClass !== "in_progress") {
            setNote({
              tone: "alert",
              message: FAILURE_MESSAGES[result.errorClass] ?? DEFAULT_FAILURE_MESSAGE,
            })
          }
          break
      }
    } catch {
      setNote({ tone: "alert", message: DEFAULT_FAILURE_MESSAGE })
    } finally {
      inFlightRef.current = false
    }
  }

  const handleMaybeLater = () => {
    if (pending) return
    fireAndForget(() => recordPasskeyDismissed(userId))
    reportTelemetryEvent("passkey_adoption_dismissed", { surface, action: "maybe_later" })
    onDismissed?.()
  }

  const handleManage = () => {
    if (onManage) {
      onManage()
    } else {
      onCompleted?.()
    }
  }

  const headline = isSuccess ? "You're all set." : "Your device is your key."
  const body = isSuccess
    ? "Your passkey is ready. Next time you sign in, you can use your device instead of entering a password."
    : "Sign in to DentalLife using your fingerprint, face recognition or device PIN. No password to remember, and no extra steps when your device supports passkeys."
  const primaryLabel = pending
    ? phase === "verifying"
      ? "Confirming…"
      : "Waiting for your device…"
    : "Create a passkey"

  const headlineClass =
    "font-heading text-xl leading-snug font-semibold tracking-[-0.015em] text-text text-balance"
  const bodyClass = "text-body leading-relaxed text-text-muted text-pretty"

  return (
    <section
      aria-labelledby={isModal || variant === "scene" ? undefined : headingId}
      className={cn(
        "flex w-full flex-col items-center gap-4 text-center",
        variant === "scene" && "mx-auto max-w-md",
      )}
    >
      <PasskeyIllustration state={illustrationState} className={variant === "scene" ? "h-32" : "h-40"} />

      <div className="flex w-full flex-col items-center gap-2.5">
        {!isSuccess && (
          <p className="text-kicker font-semibold tracking-[0.14em] text-primary-hover uppercase">
            A smarter way to sign in
          </p>
        )}
        {isModal ? (
          <>
            <p aria-hidden="true" className={headlineClass}>
              {headline}
            </p>
            <p aria-hidden="true" className={bodyClass}>
              {body}
            </p>
          </>
        ) : (
          <>
            <h2 id={headingId} aria-hidden="true" className={headlineClass}>
              {headline}
            </h2>
            <p className={bodyClass}>{body}</p>
          </>
        )}
      </div>

      {!isSuccess && (
        <ul className="grid w-full gap-2.5 text-left sm:grid-cols-3">
          {BENEFITS.map((benefit) => {
            const Icon = benefit.icon
            return (
              <li key={benefit.label} className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary-hover"
                >
                  <Icon aria-hidden="true" className="size-4" />
                </span>
                <span className="text-body leading-snug text-text">{benefit.label}</span>
              </li>
            )
          })}
        </ul>
      )}

      {note && !isSuccess && (
        <p
          role={note.tone}
          className={cn(
            "w-full rounded-md px-3 py-2 text-body leading-snug",
            note.tone === "alert" ? "bg-danger-soft text-danger-text" : "bg-surface-low text-text-muted",
          )}
        >
          {note.message}
        </p>
      )}

      <div className="flex w-full flex-col gap-2.5 sm:flex-row sm:items-stretch">
        {isSuccess ? (
          <>
            <p role="status" className="sr-only">
              Passkey ready. You&apos;re all set.
            </p>
            <Button
              type="button"
              autoFocus
              className="min-h-11 flex-1"
              onClick={() => onCompleted?.()}
            >
              Continue to DentalLife
            </Button>
            <Button type="button" variant="secondary" className="min-h-11" onClick={handleManage}>
              Manage passkeys
            </Button>
          </>
        ) : (
          <>
            <Button type="button" className="min-h-11 flex-1" loading={pending} onClick={handleCreate}>
              {primaryLabel}
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="min-h-11"
              disabled={pending}
              onClick={handleMaybeLater}
            >
              Maybe later
            </Button>
          </>
        )}
      </div>

      {!isSuccess && (
        <p className="text-meta leading-relaxed text-text-muted">
          {isModal
            ? "You can manage your passkeys anytime in Settings → Security."
            : "You can always set one up later in Settings."}
        </p>
      )}
    </section>
  )
}
