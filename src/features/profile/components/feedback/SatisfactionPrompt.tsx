import * as React from "react"
import { Check } from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"
import { Textarea } from "@/shared/ui/primitives/textarea"
import { useSpringValue } from "@/shared/lib/spring"
import { playConfirmSound, playSelectSound, playSuccessSound } from "@/shared/lib/ui-sounds"
import { FeedbackRating } from "./FeedbackRating"

export type SatisfactionPromptPayload = {
  rating: number | null
  message: string
}

export interface SatisfactionPromptProps {
  title: string
  subtitle?: string
  ratingLabel?: string
  showMessage?: boolean
  messageLabel?: string
  messagePlaceholder?: string
  submitLabel?: string
  cancelLabel?: string
  /**
   * Extra caller validation (e.g. a required category chip rendered as
   * `children`). Return a gentle hint string to block submit and show it
   * inline, or null to allow. Runs after the rating/message check.
   */
  validateSubmit?: (payload: SatisfactionPromptPayload) => string | null
  /**
   * Optional caller content rendered between the rating and the message
   * field (for example, category chips in the general feedback dialog).
   * The prompt stays Dialog-agnostic — the caller provides all chrome.
   */
  children?: React.ReactNode
  onSubmit: (payload: SatisfactionPromptPayload) => Promise<void>
  onClose: () => void
}

type PromptStatus = "idle" | "submitting" | "success" | "error"

/** Success check that pops in on the shared `pop` spring; snaps under reduced motion. */
function SuccessCheck() {
  const [scale, setScale] = useSpringValue(0.6, "pop")

  React.useEffect(() => {
    setScale(1)
  }, [setScale])

  return (
    <span aria-hidden="true" className="relative flex size-14 items-center justify-center">
      <span
        style={{ animationIterationCount: 1 }}
        className="absolute inset-0 rounded-full bg-success-soft motion-safe:animate-ping"
      />
      <span
        style={{ transform: `scale(${scale})` }}
        className="relative flex size-14 items-center justify-center rounded-full bg-success-soft text-success-text"
      >
        <Check className="size-7" strokeWidth={2.5} />
      </span>
    </span>
  )
}

/**
 * Reusable, Dialog-agnostic satisfaction prompt: a rating, an optional
 * note, and a dismiss path that is always plain. Nothing here forces a
 * rating — a note alone, or a rating alone, can be sent, and closing at
 * any point sends nothing. On failure the typed text is kept.
 */
export function SatisfactionPrompt({
  title,
  subtitle,
  ratingLabel = "How would you rate this?",
  showMessage = true,
  messageLabel = "Anything you'd like to add? (optional)",
  messagePlaceholder = "Tell us more…",
  submitLabel = "Send feedback",
  cancelLabel = "Maybe later",
  validateSubmit,
  children,
  onSubmit,
  onClose,
}: SatisfactionPromptProps) {
  const [rating, setRating] = React.useState<number | null>(null)
  const [message, setMessage] = React.useState("")
  const [status, setStatus] = React.useState<PromptStatus>("idle")
  const [hint, setHint] = React.useState<string | null>(null)
  const [error, setError] = React.useState<string | null>(null)

  const uid = React.useId().replace(/[^a-zA-Z0-9_-]/g, "")
  const ratingLabelId = `satisfaction-rating-${uid}`
  const messageId = `satisfaction-message-${uid}`
  const submitting = status === "submitting"

  async function handleSubmit() {
    if (submitting) return
    const trimmed = message.trim()
    if (rating === null && !trimmed) {
      setError(null)
      setStatus("idle")
      setHint("Add a rating or a short note — either helps.")
      return
    }
    if (validateSubmit) {
      const validationHint = validateSubmit({ rating, message: trimmed })
      if (validationHint) {
        setError(null)
        setStatus("idle")
        setHint(validationHint)
        return
      }
    }
    setHint(null)
    setError(null)
    playConfirmSound()
    setStatus("submitting")
    try {
      await onSubmit({ rating, message: trimmed })
      setStatus("success")
    } catch (err) {
      setStatus("error")
      setError(
        err instanceof Error && err.message
          ? err.message
          : "Could not send that just now. Your note is still here — please try again.",
      )
    }
  }

  React.useEffect(() => {
    if (status === "success") playSuccessSound()
  }, [status])

  if (status === "success") {
    return (
      <div
        role="status"
        className="flex flex-col items-center gap-2.5 py-2 text-center motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-95 motion-safe:duration-[var(--motion-dialog)] motion-safe:ease-[var(--ease-out)]"
      >
        <SuccessCheck />
        <h2 className="text-base font-semibold text-foreground">Thank you — that helps.</h2>
        <p className="max-w-sm text-sm text-text-muted">
          Your feedback goes straight to the developer. No account details are attached beyond your
          clinic sign-in.
        </p>
        <Button type="button" onClick={onClose} className="mt-2 min-h-11 rounded-full px-7">
          Done
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-[var(--motion-dialog)] motion-safe:ease-[var(--ease-out)]">
      <div>
        <h2 className="text-base font-semibold text-foreground">{title}</h2>
        {subtitle ? <p className="mt-0.5 text-sm leading-snug text-text-muted">{subtitle}</p> : null}
      </div>

      <div
        style={{ animationDelay: "40ms" }}
        className="flex flex-col gap-2 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-[var(--motion-dialog)] motion-safe:ease-[var(--ease-out)] motion-safe:[animation-fill-mode:backwards]"
      >
        <span id={ratingLabelId} className="text-sm font-medium text-foreground">
          {ratingLabel}
        </span>
        <FeedbackRating
          value={rating}
          onChange={(next) => {
            setRating(next)
            setHint(null)
            playSelectSound()
          }}
        />
      </div>

      {children ? (
        <div
          style={{ animationDelay: "100ms" }}
          className="motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-[var(--motion-dialog)] motion-safe:ease-[var(--ease-out)] motion-safe:[animation-fill-mode:backwards]"
        >
          {children}
        </div>
      ) : null}

      {showMessage ? (
        <div
          style={{ animationDelay: "160ms" }}
          className="flex flex-col gap-1.5 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-[var(--motion-dialog)] motion-safe:ease-[var(--ease-out)] motion-safe:[animation-fill-mode:backwards]"
        >

          <label htmlFor={messageId} className="text-sm font-medium text-foreground">
            {messageLabel}
          </label>
          <Textarea
            id={messageId}
            className="rounded-2xl bg-surface-low"
            value={message}
            onChange={(event) => {
              setMessage(event.target.value)
              setHint(null)
            }}
            placeholder={messagePlaceholder}
            rows={3}
            maxLength={2000}
          />
          <p className="text-xs text-text-muted">
            Goes only to the developer. Please don&rsquo;t include patient names or clinical details.
          </p>
        </div>
      ) : null}

      {hint ? (
        <p role="status" className="text-sm text-text-muted">
          {hint}
        </p>
      ) : null}
      {status === "error" && error ? (
        <p role="alert" className="text-sm text-danger-text">
          {error}
        </p>
      ) : null}

      <div
        style={{ animationDelay: "220ms" }}
        className="flex flex-col-reverse gap-2 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-[var(--motion-dialog)] motion-safe:ease-[var(--ease-out)] motion-safe:[animation-fill-mode:backwards] sm:flex-row sm:justify-end"
      >
        <Button
          type="button"
          variant="outline"
          onClick={onClose}
          disabled={submitting}
          className="min-h-11 rounded-full px-6"
        >
          {cancelLabel}
        </Button>
        <Button
          type="button"
          onClick={() => void handleSubmit()}
          disabled={submitting}
          loading={submitting}
          className="min-h-11 rounded-full px-6"
        >
          {submitLabel}
        </Button>
      </div>
    </div>
  )
}
