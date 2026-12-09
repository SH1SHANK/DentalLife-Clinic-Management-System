import * as React from "react"
import { useBlocker } from "react-router"

/**
 * Protects in-progress edits: a browser unload prompt and an in-app route
 * blocker that share one allow-leave latch set just before an intended
 * navigation (save, cancel, archive).
 */
export function useUnsavedChanges(hasUnsavedChanges: boolean) {
  const allowLeaveRef = React.useRef(false)

  React.useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (hasUnsavedChanges && !allowLeaveRef.current) {
        event.preventDefault()
      }
    }
    window.addEventListener("beforeunload", onBeforeUnload)
    return () => window.removeEventListener("beforeunload", onBeforeUnload)
  }, [hasUnsavedChanges])

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      hasUnsavedChanges &&
      !allowLeaveRef.current &&
      currentLocation.pathname !== nextLocation.pathname,
  )

  const allowLeave = React.useCallback(() => {
    allowLeaveRef.current = true
  }, [])

  return { blocker, allowLeave }
}
