import * as React from "react"
import { Link, useRouteError } from "react-router"
import { RefreshCw } from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"
import { ErrorPage } from "@/shared/ui/composites/error-page"
import { classifyError } from "@/shared/lib/error-kind"
import { ErrorBoundary as ReactErrorBoundary } from "react-error-boundary"
import { reportUiError } from "@/shared/lib/telemetry-emit"

/**
 * Classified recovery screen for unexpected UI or route rendering
 * errors. Copy follows the error kind (404 detour, failed-import
 * update hint, session expired, …) with a sanitized, copyable
 * diagnostic report. Never renders stack traces or clinical state,
 * and never clears authentication state.
 */
export function AppErrorFallback({
  error,
  onReset,
  onReload = () => window.location.reload(),
}: {
  error?: unknown
  onReset?: () => void
  onReload?: () => void
}) {
  const classified = classifyError(error)
  const message = error instanceof Error ? error.message : undefined
  const diagnosticId = React.useMemo(() => reportUiError(error), [error])
  return (
    <div className="grid min-h-dvh place-items-center bg-background px-4 py-10">
      <ErrorPage
        classified={classified}
        diagnostic={{
          classified,
          message,
          route: typeof window !== "undefined" ? window.location.pathname : undefined,
          diagnosticId: diagnosticId || undefined,
        }}
        actions={
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {onReset ? (
              <Button type="button" variant="outline" onClick={onReset}>
                Try again
              </Button>
            ) : null}
            <Button type="button" onClick={onReload}>
              <RefreshCw className="size-4" aria-hidden="true" />
              Reload page
            </Button>
          </div>
        }
      />
    </div>
  )
}

interface ErrorBoundaryProps {
  children: React.ReactNode
  onReset?: () => void
  onReload?: () => void
}

/**
 * Application-level error boundary (react-error-boundary, adopted 11.9 —
 * replaces a hand-written class boundary). Errors are classified for
 * copy/diagnostics; the raw error is handed to the telemetry pipeline
 * via reportUiError (sanitized copies only — see
 * infrastructure/posthog), and the generated diagnostic id shown in
 * the report correlates the user's copy with the captured issue.
 */
export function ErrorBoundary({ children, onReset, onReload }: ErrorBoundaryProps) {
  return (
    <ReactErrorBoundary
      onError={(error) => {
        reportUiError(error)
      }}
      fallbackRender={({ error, resetErrorBoundary }) => (
        <AppErrorFallback
          error={error}
          onReset={() => {
            onReset?.()
            resetErrorBoundary()
          }}
          onReload={onReload}
        />
      )}
    >
      {children}
    </ReactErrorBoundary>
  )
}

export function RouteErrorFallback() {
  const error = useRouteError()
  return <RouteErrorContent error={error} />
}

export function RouteErrorContent({ error }: { error?: unknown }) {
  const classified = classifyError(error)
  const message = error instanceof Error ? error.message : undefined
  const diagnosticId = React.useMemo(() => reportUiError(error), [error])
  return (
    <div className="grid min-h-dvh place-items-center bg-background px-4 py-10">
      <ErrorPage
        classified={classified}
        diagnostic={{
          classified,
          message,
          route: typeof window !== "undefined" ? window.location.pathname : undefined,
          diagnosticId: diagnosticId || undefined,
        }}
        actions={
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <Button type="button" asChild>
              <Link to="/today">Go to overview</Link>
            </Button>
            <Button type="button" variant="outline" onClick={() => window.location.reload()}>
              Reload page
            </Button>
          </div>
        }
      />
    </div>
  )
}
