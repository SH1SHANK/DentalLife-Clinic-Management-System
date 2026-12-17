import * as React from "react"
import { ErrorBoundary as ReactErrorBoundary } from "react-error-boundary"
import { hasPendingTourStart, TOUR_START_EVENT } from "./persistence.ts"

const LazyTourHostImpl = React.lazy(() =>
  import("./TourHostImpl.tsx").then(({ TourHostImpl }) => ({
    default: TourHostImpl,
  })),
)

/**
 * Lightweight shell gate for the interactive tour. Keeps the engine,
 * chapters, and practice demos out of the returning-user shell bundle
 * until a first-run or replay start flag is actually present.
 * Wrapped in an ErrorBoundary so a stale deploy-skew chunk never
 * breaks clinical routes.
 */
export function TourHost() {
  const [activated, setActivated] = React.useState<boolean>(() =>
    hasPendingTourStart(),
  )

  React.useEffect(() => {
    if (activated) return
    if (hasPendingTourStart()) {
      setActivated(true)
      return
    }
    const onStart = () => setActivated(true)
    window.addEventListener(TOUR_START_EVENT, onStart)
    return () => window.removeEventListener(TOUR_START_EVENT, onStart)
  }, [activated])

  if (!activated) return null

  return (
    <ReactErrorBoundary fallback={null}>
      <React.Suspense fallback={null}>
        <LazyTourHostImpl />
      </React.Suspense>
    </ReactErrorBoundary>
  )
}
