import * as React from "react"
import { LifeBuoy } from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"
import {
  AnimatedErrorIcon,
  AnimatedIconImage,
  ERROR_ICON_ASSETS,
} from "@/shared/ui/composites/animated-error-icons"
import { CopyFeedbackButton } from "@/shared/ui/composites/copy-feedback-button"
import {
  buildDiagnosticReport,
  serviceWorkerState,
  type DiagnosticContext,
} from "@/shared/lib/diagnostics"
import type { ClassifiedError, ErrorKind } from "@/shared/lib/error-kind"
import { cn } from "@/shared/lib/utils"

/** Per-kind colourway: soft medallion fill, icon ink, dashed ring, ambient blob. */
const KIND_THEME: Record<
  ErrorKind,
  { soft: string; text: string; ring: string; blob: string }
> = {
  invalid_request: {
    soft: "bg-warning-soft",
    text: "text-warning-text",
    ring: "border-warning/40",
    blob: "bg-warning-soft",
  },
  unauthorized: {
    soft: "bg-cat-violet-soft",
    text: "text-cat-violet",
    ring: "border-cat-violet/40",
    blob: "bg-cat-violet-soft",
  },
  forbidden: {
    soft: "bg-danger-soft",
    text: "text-danger-text",
    ring: "border-danger/40",
    blob: "bg-danger-soft",
  },
  not_found: {
    soft: "bg-primary-soft",
    text: "text-primary-hover",
    ring: "border-primary/40",
    blob: "bg-primary-soft",
  },
  conflict: {
    soft: "bg-brand-tertiary-soft",
    text: "text-brand-tertiary",
    ring: "border-brand-tertiary/40",
    blob: "bg-brand-tertiary-soft",
  },
  rate_limited: {
    soft: "bg-warning-soft",
    text: "text-warning-text",
    ring: "border-warning/40",
    blob: "bg-warning-soft",
  },
  server: {
    soft: "bg-primary-soft",
    text: "text-primary-hover",
    ring: "border-primary/40",
    blob: "bg-primary-soft",
  },
  unavailable: {
    soft: "bg-cat-teal-soft",
    text: "text-cat-teal",
    ring: "border-cat-teal/40",
    blob: "bg-cat-teal-soft",
  },
  network: {
    soft: "bg-cat-teal-soft",
    text: "text-cat-teal",
    ring: "border-cat-teal/40",
    blob: "bg-cat-teal-soft",
  },
  offline: {
    soft: "bg-cat-teal-soft",
    text: "text-cat-teal",
    ring: "border-cat-teal/40",
    blob: "bg-cat-teal-soft",
  },
  session_expired: {
    soft: "bg-cat-violet-soft",
    text: "text-cat-violet",
    ring: "border-cat-violet/40",
    blob: "bg-cat-violet-soft",
  },
  failed_import: {
    soft: "bg-warning-soft",
    text: "text-warning-text",
    ring: "border-warning/40",
    blob: "bg-warning-soft",
  },
  render: {
    soft: "bg-primary-soft",
    text: "text-primary-hover",
    ring: "border-primary/40",
    blob: "bg-primary-soft",
  },
}

const ENTER_CLASS =
  "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 motion-safe:duration-[var(--motion-dialog)] motion-safe:ease-[var(--ease-out)] motion-safe:[animation-fill-mode:backwards]"

function enterDelay(ms: number): React.CSSProperties {
  return { animationDelay: `${ms}ms` }
}

/**
 * Discreet, collapsed-by-default disclosure of the allowlisted
 * diagnostic report with copy-to-clipboard feedback. The report is
 * built only from sanitized fields (see diagnostics.ts) — opening this
 * never serializes raw errors, URLs with query strings, or tokens.
 */
export function DiagnosticDetails({ context }: { context: DiagnosticContext }) {
  const [report, setReport] = React.useState<string | null>(null)

  async function ensureReport(): Promise<string> {
    if (report) return report
    const text = buildDiagnosticReport(context, { swState: await serviceWorkerState() })
    setReport(text)
    return text
  }

  return (
    <details
      className="mt-4 text-left"
      onToggle={(event) => {
        if ((event.currentTarget as HTMLDetailsElement).open) void ensureReport()
      }}
    >
      <summary className="cursor-pointer text-center text-xs font-medium text-text-muted outline-none hover:text-text focus-visible:ring-2 focus-visible:ring-primary/30">
        Technical details
      </summary>
      <div className="mt-3 rounded-lg border border-border bg-surface-low/60 p-3">
        <pre className="max-h-48 overflow-auto text-xs leading-relaxed whitespace-pre-wrap break-words text-text-muted">
          {report ?? "Preparing report…"}
        </pre>
        <div className="mt-2.5 flex justify-end">
          <CopyFeedbackButton
            variant="ghost"
            size="sm"
            label="Copy diagnostic details"
            onCopy={async () => {
              const text = await ensureReport()
              await navigator.clipboard.writeText(text)
              return true
            }}
          />
        </div>
      </div>
    </details>
  )
}

/**
 * Full-page error experience for the DentalLife error family: an
 * animated per-kind SVG medallion over drifting colour fields, calm
 * plain-language copy, caller-owned recovery actions, and optional
 * sanitized diagnostics. Container-friendly (works standalone at the
 * root boundary and inside the shell for 404s).
 */
export function ErrorPage({
  classified,
  actions,
  diagnostic,
  className,
}: {
  classified: ClassifiedError
  actions?: React.ReactNode
  diagnostic?: DiagnosticContext
  className?: string
}) {
  const theme = KIND_THEME[classified.kind]

  return (
    <section
      role="alert"
      aria-live="assertive"
      className={cn(
        "relative mx-auto w-full max-w-2xl overflow-hidden rounded-3xl border border-border-subtle bg-card shadow-elev-3 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-[0.98] motion-safe:duration-[var(--motion-dialog)] motion-safe:ease-[var(--ease-out)]",
        className,
      )}
    >
      <div
        aria-hidden="true"
        className={cn("err-drift pointer-events-none absolute -top-28 -right-28 size-72 rounded-full opacity-70 blur-2xl", theme.blob)}
      />
      <div
        aria-hidden="true"
        className="err-drift pointer-events-none absolute -bottom-36 -left-28 size-72 rounded-full bg-primary-soft opacity-60 blur-2xl"
        style={{ animationDelay: "-9s" }}
      />
      <span
        aria-hidden="true"
        className={cn("err-float pointer-events-none absolute top-10 left-[16%] size-2 rounded-full bg-current opacity-40", theme.text)}
        style={{ animationDelay: "0.6s" }}
      />
      <span
        aria-hidden="true"
        className={cn("err-float pointer-events-none absolute right-[18%] bottom-14 size-2.5 rounded-full bg-current opacity-30", theme.text)}
        style={{ animationDelay: "1.4s" }}
      />

      <div className="relative flex flex-col items-center px-6 py-10 text-center sm:px-10 sm:py-12">
        <div style={enterDelay(0)} className={cn("relative size-28 sm:size-32", ENTER_CLASS)}>
          <span
            aria-hidden="true"
            className={cn(
              "absolute inset-0 rounded-full border-2 border-dashed motion-safe:animate-[spin_18s_linear_infinite]",
              theme.ring,
            )}
          />
          <span
            aria-hidden="true"
            className={cn(
              "absolute inset-2.5 flex items-center justify-center overflow-hidden rounded-[27%] bg-white shadow-sm ring-1 ring-border",
            )}
          >
            <AnimatedIconImage
              name={ERROR_ICON_ASSETS[classified.kind]}
              className="size-full object-cover"
              fallback={
                <AnimatedErrorIcon kind={classified.kind} className={cn("size-[72px]", theme.text)} />
              }
            />
          </span>
        </div>

        <span
          style={enterDelay(60)}
          className={cn(
            "mt-6 inline-flex items-center rounded-full border border-border bg-surface-low px-2.5 py-0.5 font-mono text-[11px] font-medium tracking-widest text-text-muted",
            ENTER_CLASS,
          )}
        >
          {classified.code}
          {classified.status ? ` · ${classified.status}` : ""}
        </span>

        <h1
          style={enterDelay(120)}
          className={cn(
            "mt-4 font-heading text-2xl leading-tight font-semibold tracking-[-0.015em] text-foreground sm:text-[28px]",
            ENTER_CLASS,
          )}
        >
          {classified.title}
        </h1>
        <p
          style={enterDelay(180)}
          className={cn("mt-2.5 max-w-md text-[15px] leading-relaxed text-text-muted", ENTER_CLASS)}
        >
          {classified.description}
        </p>

        <div style={enterDelay(240)} className={cn("mt-7 w-full max-w-md", ENTER_CLASS)}>
          {actions}
          {diagnostic ? <DiagnosticDetails context={diagnostic} /> : null}
          {diagnostic ? (
            <div className="mt-3 flex justify-center">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  window.dispatchEvent(
                    new CustomEvent("dentallife:open-help", {
                      detail: { category: "bug" },
                    }),
                  )
                }
              >
                <LifeBuoy aria-hidden="true" /> Get help
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  )
}
