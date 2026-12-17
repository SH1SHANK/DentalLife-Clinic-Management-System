import * as React from "react"
import {
  Bug,
  CheckCircle2,
  Lightbulb,
  MessageCircleQuestion,
  Sparkles,
  Star,
} from "lucide-react"
import { Dialog, DialogContent, DialogTitle } from "@/shared/ui/primitives/dialog"
import { cn } from "@/shared/lib/utils"
import { playSelectSound } from "@/shared/lib/ui-sounds"
import {
  listMySupportRequests,
  submitSupportRequest,
  type SupportCategory,
} from "../../api/support"
import { SatisfactionPrompt } from "./SatisfactionPrompt"

export interface FeedbackDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

const CATEGORY_OPTIONS: ReadonlyArray<{
  id: SupportCategory
  label: string
  description: string
  Icon: typeof Bug
  recentLabel: string
  placeholder: string
}> = [
  {
    id: "how_to",
    label: "Question",
    description: "Quick help with how something works",
    Icon: MessageCircleQuestion,
    recentLabel: "Question",
    placeholder: "Ask away…",
  },
  {
    id: "feature_request",
    label: "Suggestion",
    description: "An idea to make your day easier",
    Icon: Lightbulb,
    recentLabel: "Suggestion",
    placeholder: "What would make your day easier?",
  },
  {
    id: "bug",
    label: "Something's wrong",
    description: "An error or something behaving oddly",
    Icon: Bug,
    recentLabel: "Bug report",
    placeholder: "What happened, and where? Screenshots help but aren't required.",
  },
  {
    id: "other",
    label: "Other",
    description: "Anything else on your mind",
    Icon: Sparkles,
    recentLabel: "Other",
    placeholder: "Tell us more…",
  },
]

const DEFAULT_PLACEHOLDER = "Tell us more…"

type RecentRequest = Awaited<ReturnType<typeof listMySupportRequests>>[number]

function recentCategoryLabel(category: string): string {
  return CATEGORY_OPTIONS.find((option) => option.id === category)?.recentLabel ?? "Other"
}

function statusLabel(status: string): string {
  switch (status) {
    case "new":
      return "Received"
    case "acknowledged":
      return "We're on it"
    case "resolved":
      return "Resolved"
    default:
      return status
  }
}

function formatDate(createdAt: string): string {
  const date = new Date(createdAt)
  if (Number.isNaN(date.getTime())) return ""
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date)
}

/**
 * General feedback dialog: satisfaction first, then what the feedback is
 * about, then an optional note. Always optional and always dismissible —
 * no auto-close timer, no forced flow. Recent submissions are read back
 * (own requests only) so staff can see where their feedback landed.
 */
export function FeedbackDialog({ open, onOpenChange }: FeedbackDialogProps) {
  const [category, setCategory] = React.useState<SupportCategory | null>(null)
  const [recent, setRecent] = React.useState<RecentRequest[]>([])
  const [recentLoading, setRecentLoading] = React.useState(false)
  const [submitted, setSubmitted] = React.useState(false)
  // Incremented on every open so the prompt remounts with fresh state.
  const [session, setSession] = React.useState(0)

  React.useEffect(() => {
    if (!open) return
    setSession((count) => count + 1)
    setCategory(null)
    setSubmitted(false)
    setRecent([])
    setRecentLoading(true)
    let cancelled = false
    listMySupportRequests()
      .then((rows) => {
        if (cancelled) return
        setRecent(rows.slice(0, 5))
        setRecentLoading(false)
      })
      .catch(() => {
        // listMySupportRequests never throws by contract; if it ever
        // does, the section simply stays hidden.
        if (cancelled) return
        setRecent([])
        setRecentLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open])

  const selectedOption = CATEGORY_OPTIONS.find((option) => option.id === category)
  const showRecent = open && !submitted && (recentLoading || recent.length > 0)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent mobileSheet aria-describedby={undefined} className="sm:max-w-lg">
        <DialogTitle className="sr-only">Give feedback</DialogTitle>

        <SatisfactionPrompt
          key={session}
          title="How's DentalLife working for you?"
          subtitle="A quick rating, a suggestion, or a spotted error — anything helps the clinic's software get better. Always optional."
          ratingLabel="Your overall satisfaction"
          messageLabel="Anything you'd like to add? (optional)"
          messagePlaceholder={selectedOption?.placeholder ?? DEFAULT_PLACEHOLDER}
          submitLabel="Send feedback"
          validateSubmit={() =>
            category
              ? null
              : "Pick what this is about first — Question, Suggestion, Something's wrong, or Other."
          }
          onSubmit={async ({ rating, message }) => {
            if (!category) {
              throw new Error(
                "Pick what this is about first — Question, Suggestion, Something's wrong, or Other.",
              )
            }
            await submitSupportRequest({
              category,
              message,
              rating: rating ?? undefined,
            })
            setSubmitted(true)
          }}
          onClose={() => onOpenChange(false)}
        >
          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-medium text-foreground">What&rsquo;s this about?</legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="group" aria-label="What's this about?">
              {CATEGORY_OPTIONS.map((option, index) => {
                const active = category === option.id
                const Icon = option.Icon
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setCategory(option.id)
                      playSelectSound()
                    }}
                    style={{ animationDelay: `${index * 60}ms` }}
                    className={cn(
                      "relative flex min-h-[4.25rem] items-center gap-3 rounded-2xl border p-3.5 text-left transition-[border-color,background-color,box-shadow,transform] duration-[var(--motion-hover)] ease-[var(--ease-out)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-95 motion-safe:[animation-fill-mode:backwards] motion-safe:hover:-translate-y-0.5",
                      active
                        ? "border-primary bg-primary-soft shadow-sm ring-1 ring-primary"
                        : "border-border bg-surface shadow-sm hover:border-border-standard hover:shadow",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "flex size-10 shrink-0 items-center justify-center rounded-full transition-colors duration-[var(--motion-hover)]",
                        active
                          ? "bg-primary text-on-primary"
                          : "bg-primary-soft text-primary-hover",
                      )}
                    >
                      <Icon aria-hidden="true" className="size-5" strokeWidth={1.9} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-foreground">
                        {option.label}
                      </span>
                      <span className="block text-xs leading-snug text-text-muted">
                        {option.description}
                      </span>
                    </span>
                    {active ? (
                      <CheckCircle2
                        aria-hidden="true"
                        className="absolute top-2.5 right-2.5 size-5 fill-primary text-on-primary motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-50 motion-safe:duration-[var(--motion-press)]"
                      />
                    ) : (
                      <span
                        aria-hidden="true"
                        className="absolute top-3 right-3 size-4 rounded-full border border-border"
                      />
                    )}
                  </button>
                )
              })}
            </div>
          </fieldset>
        </SatisfactionPrompt>

        {showRecent ? (
          <section
            aria-label="Your recent feedback"
            className="flex flex-col gap-2 border-t border-border-subtle pt-4"
          >
            <h3 className="text-sm font-semibold text-foreground">Your recent feedback</h3>
            {recentLoading ? (
              <>
                <div className="flex flex-col gap-2" aria-hidden="true">
                  {[0, 1].map((row) => (
                    <div
                      key={row}
                      className="h-11 animate-pulse rounded-lg bg-surface-low motion-reduce:animate-none"
                    />
                  ))}
                </div>
                <span className="sr-only" role="status">
                  Loading your recent feedback…
                </span>
              </>
            ) : (
              <ul className="flex flex-col gap-1">
                {recent.map((request) => (
                  <li
                    key={request.id}
                    className="flex min-h-11 items-center gap-3 rounded-lg px-2 py-1.5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-foreground">
                        {recentCategoryLabel(request.category)}
                      </p>
                      <p className="text-xs text-text-muted">{formatDate(request.createdAt)}</p>
                    </div>
                    {request.rating !== null ? (
                      <span
                        className="flex shrink-0 items-center gap-0.5"
                        role="img"
                        aria-label={`Rated ${request.rating} of 5`}
                      >
                        {[1, 2, 3, 4, 5].map((star) => (
                          <Star
                            key={star}
                            aria-hidden="true"
                            className={cn(
                              "size-3.5",
                              star <= (request.rating ?? 0)
                                ? "fill-primary text-primary"
                                : "text-text-muted",
                            )}
                          />
                        ))}
                      </span>
                    ) : null}
                    <span className="shrink-0 rounded-full bg-primary-soft px-2 py-0.5 text-xs font-medium text-primary-hover">
                      {statusLabel(request.status)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
