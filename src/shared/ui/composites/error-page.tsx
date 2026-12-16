import { BrandLogo } from "@/shared/ui/brand"
import * as React from "react"
import {
  AlertTriangle,
  CloudOff,
  FileX2,
  GitCompareArrows,
  Hourglass,
  KeyRound,
  Lock,
  LogIn,
  PackageOpen,
  SearchX,
  ServerCrash,
  WifiOff,
} from "lucide-react"
import { LifeBuoy } from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"
import { ErrorState } from "@/shared/ui/composites/error-state"
import { CopyFeedbackButton } from "@/shared/ui/composites/copy-feedback-button"
import {
  buildDiagnosticReport,
  serviceWorkerState,
  type DiagnosticContext,
} from "@/shared/lib/diagnostics"
import type { ClassifiedError, ErrorKind } from "@/shared/lib/error-kind"
import { cn } from "@/shared/lib/utils"

const KIND_ICONS: Record<ErrorKind, React.ReactNode> = {
  invalid_request: <AlertTriangle aria-hidden="true" className="size-5" />,
  unauthorized: <LogIn aria-hidden="true" className="size-5" />,
  forbidden: <Lock aria-hidden="true" className="size-5" />,
  not_found: <SearchX aria-hidden="true" className="size-5" />,
  conflict: <GitCompareArrows aria-hidden="true" className="size-5" />,
  rate_limited: <Hourglass aria-hidden="true" className="size-5" />,
  server: <ServerCrash aria-hidden="true" className="size-5" />,
  unavailable: <CloudOff aria-hidden="true" className="size-5" />,
  network: <WifiOff aria-hidden="true" className="size-5" />,
  offline: <WifiOff aria-hidden="true" className="size-5" />,
  session_expired: <KeyRound aria-hidden="true" className="size-5" />,
  failed_import: <PackageOpen aria-hidden="true" className="size-5" />,
  render: <FileX2 aria-hidden="true" className="size-5" />,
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
 * Full-page error experience for the DentalLife error family: brand
 * card, kind-specific icon, calm plain-language copy, caller-owned
 * recovery actions, and optional sanitized diagnostics.
 */
export function ErrorPage({
  standalone,
  classified,
  actions,
  diagnostic,
  className,
}: {
  standalone?: boolean
  classified: ClassifiedError
  actions?: React.ReactNode
  diagnostic?: DiagnosticContext
  className?: string
}) {
  return (
    <div className={cn("animate-in fade-in duration-300 motion-reduce:animate-none", className)}>
      {standalone && <BrandLogo variant="emblem" className="mx-auto mt-8 block size-14" />}
      <ErrorState
        icon={KIND_ICONS[classified.kind]}
        title={classified.title}
        description={classified.description}
        actions={
          <>
            {actions}
            {diagnostic ? <DiagnosticDetails context={diagnostic} /> : null}
            {diagnostic ? (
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
            ) : null}
          </>
        }
      />
    </div>
  )
}
