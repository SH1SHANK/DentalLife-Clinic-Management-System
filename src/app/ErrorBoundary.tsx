import * as React from "react"
import { AlertTriangle, RefreshCw } from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"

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
    <div
      role="alert"
      aria-live="assertive"
      className="flex min-h-64 w-full items-center justify-center bg-background p-6"
    >
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 text-center shadow-sm">
        <div className="mx-auto mb-4 flex size-11 items-center justify-center rounded-full bg-destructive/10 text-destructive">
          <AlertTriangle className="size-5" aria-hidden="true" />
        </div>
        <h1 className="font-heading text-lg font-semibold text-foreground">
          {title}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {description}
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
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
      </div>
    </div>
  )
}

interface ErrorBoundaryProps {
  children: React.ReactNode
  onReset?: () => void
  onReload?: () => void
}

interface ErrorBoundaryState {
  hasError: boolean
}

/**
 * Application-level React error boundary with safe retry and reload recovery.
 */
export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true }
  }

  componentDidCatch(_error: Error, _info: React.ErrorInfo): void {
    // Intentionally omit raw error/stack logging to avoid leaking clinical context.
  }

  handleReset = () => {
    this.props.onReset?.()
    this.setState({ hasError: false })
  }

  render() {
    if (this.state.hasError) {
      return (
        <AppErrorFallback
          onReset={this.handleReset}
          onReload={this.props.onReload}
        />
      )
    }
    return this.props.children
  }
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
