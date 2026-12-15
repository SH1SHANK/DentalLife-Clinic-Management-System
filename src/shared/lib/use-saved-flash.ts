import * as React from "react"

/**
 * Brief confirmed-success flash for a save action, e.g.
 * `const [saved, flashSaved] = useSavedFlash()` then
 * `<Button saved={saved}>`. The caller decides when the server has
 * confirmed; this hook only owns the visible window (~1600 ms).
 * Re-flashing clears the previous timer so a stale timeout can never
 * clear a newer flash early, and the timer is cleared on unmount.
 */
export function useSavedFlash(durationMs = 1600) {
  const [saved, setSaved] = React.useState(false)
  const timerRef = React.useRef<number | undefined>(undefined)

  React.useEffect(() => () => window.clearTimeout(timerRef.current), [])

  const flashSaved = React.useCallback(() => {
    window.clearTimeout(timerRef.current)
    setSaved(true)
    timerRef.current = window.setTimeout(() => setSaved(false), durationMs)
  }, [durationMs])

  return [saved, flashSaved] as const
}
