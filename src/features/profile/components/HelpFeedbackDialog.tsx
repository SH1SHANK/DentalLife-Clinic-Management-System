import * as React from "react"
import { CheckCircle2, Compass, LifeBuoy } from "lucide-react"
import { useNavigate } from "react-router"
import { useAuth } from "@/features/auth"
import { requestTourReplay } from "@/features/onboarding"
import { getWorkspacePreferences } from "@/shared/lib/preferences"
import { Button } from "@/shared/ui/primitives/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/primitives/dialog"
import { Textarea } from "@/shared/ui/primitives/textarea"
import { cn } from "@/shared/lib/utils"
import {
  submitSupportRequest,
  type SupportCategory,
} from "../api/support"

const CATEGORIES: ReadonlyArray<{ id: SupportCategory; label: string }> = [
  { id: "bug", label: "Something isn't working" },
  { id: "how_to", label: "How do I…?" },
  { id: "feature_request", label: "Feature request" },
  { id: "other", label: "Other" },
]

export interface HelpFeedbackDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialCategory?: SupportCategory
}

/**
 * Private support inbox form (staff-authenticated). Messages are
 * stored only in Supabase (support_requests) for developer triage
 * in the dashboard — never sent to analytics. Only the category
 * enum leaves via telemetry (see api/support.ts).
 */
export function HelpFeedbackDialog({
  open,
  onOpenChange,
  initialCategory,
}: HelpFeedbackDialogProps) {
  const navigate = useNavigate()
  const { userId, can } = useAuth()
  const [category, setCategory] =
    React.useState<SupportCategory>(initialCategory ?? "other")
  const [message, setMessage] = React.useState("")
  const [submitting, setSubmitting] = React.useState(false)
  const [submitted, setSubmitted] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (open) {
      setSubmitted(false)
      setError(null)
      setCategory(initialCategory ?? "other")
    }
  }, [open, initialCategory])

  async function handleSubmit() {
    const trimmed = message.trim()
    if (!trimmed || trimmed.length > 2000) {
      setError("Please write a short message (up to 2000 characters).")
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      await submitSupportRequest({ category, message: trimmed })
      setMessage("")
      setSubmitted(true)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not send your request. Please try again.",
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            <span className="inline-flex items-center gap-2">
              <LifeBuoy aria-hidden="true" className="size-5" />
              Help &amp; feedback
            </span>
          </DialogTitle>
          <DialogDescription>
            Send a private message to the DentalLife developer. Please
            don’t include patient names, OP numbers, or clinical details.
          </DialogDescription>
        </DialogHeader>

        {submitted ? (
          <div className="flex flex-col items-start gap-2 py-2" role="status">
            <span className="inline-flex items-center gap-2 text-sm font-semibold text-success-text">
              <CheckCircle2 aria-hidden="true" className="size-5" />
              Request sent
            </span>
            <p className="text-sm text-text-muted">
              The developer reads every request in the support inbox and
              replies by email.
            </p>
          </div>
        ) : (
          <>
            <fieldset className="flex flex-col gap-2">
              <legend className="text-sm font-medium">Category</legend>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Category">
                {CATEGORIES.map((option) => {
                  const active = category === option.id
                  return (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setCategory(option.id)}
                      className={cn(
                        "min-h-11 rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        active
                          ? "border-primary bg-primary-soft font-semibold text-primary-hover"
                          : "border-border bg-surface text-foreground hover:bg-hover-subtle",
                      )}
                    >
                      {option.label}
                    </button>
                  )
                })}
              </div>
            </fieldset>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="help-feedback-message" className="text-sm font-medium">
                Message
              </label>
              <Textarea
                id="help-feedback-message"
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                placeholder="What happened, and what were you trying to do?"
                rows={5}
                maxLength={2000}
              />
              <p className="text-xs text-text-muted">
                Goes only to the developer’s private support inbox — never
                into analytics.
              </p>
            </div>
            {error ? (
              <p role="alert" className="text-sm text-danger-text">
                {error}
              </p>
            ) : null}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-low px-3 py-2.5">
              <span className="text-xs text-text-muted">
                Want a quick walkthrough of DentalLife?
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  onOpenChange(false)
                  requestTourReplay(userId)
                  const prefs = getWorkspacePreferences()
                  const target =
                    prefs.landingPage === "patients" && can("patients.view")
                      ? "/patients"
                      : prefs.landingPage === "calendar" && can("appointments.view")
                        ? "/calendar"
                        : "/today"
                  navigate(target)
                }}
              >
                <Compass aria-hidden="true" />
                Take the DentalLife tour again
              </Button>
            </div>
          </>
        )}

        <DialogFooter>
          {submitted ? (
            <Button type="button" onClick={() => onOpenChange(false)}>
              Done
            </Button>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={submitting}
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={() => void handleSubmit()}
                disabled={submitting || message.trim().length === 0}
                loading={submitting}
              >
                Send request
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
