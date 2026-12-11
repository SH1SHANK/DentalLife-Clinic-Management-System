import * as React from "react"
import { RefreshCw } from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"
import { ErrorState } from "@/shared/ui/composites/error-state"
import { ErrorBoundary as ReactErrorBoundary } from "react-error-boundary"

interface AppErrorFallbackProps {
  title?: string
  description?: string
  onReset?: () => void
  onReload?: () => void
}

/**
 * Accessible recovery screen for unexpected UI or route rendering errors.
 * Never renders stack traces or clinical state.
 */
export function AppErrorFallback({
  title = "Something went wrong",
  description = "DentalLife encountered an unexpected display error. Your clinical records were not modified. Try again or reload the page.",
  onReset,
  onReload = () => window.location.reload(),
}: AppErrorFallbackProps) {
  return (
    <ErrorState
      title={title}
      description={description}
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
  )
}

interface ErrorBoundaryProps {
  children: React.ReactNode
  onReset?: () => void
  onReload?: () => void
}

/**
 * Application-level error boundary (react-error-boundary, adopted 11.9 —
 * replaces a hand-written class boundary). Errors are intentionally not
 * logged: raw errors can carry clinical context in their messages.
 */
export function ErrorBoundary({ children, onReset, onReload }: ErrorBoundaryProps) {
  return (
    <ReactErrorBoundary
      onError={() => {}}
      fallbackRender={({ resetErrorBoundary }) => (
        <AppErrorFallback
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
  return (
    <AppErrorFallback
      title="Unable to display this page"
      description="This view encountered an unexpected error. Try reloading or returning to the patients list."
      onReset={() => window.location.assign("/patients")}
    />
  )
}
