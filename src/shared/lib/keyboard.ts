import * as React from "react"

/**
 * Cmd/Ctrl+Enter submission for clinical forms. Plain Enter keeps its
 * native meaning everywhere (newline in textareas, submit only where
 * the form already does that). IME composition and repeats are ignored;
 * callers gate `enabled` on open/saving/disabled state and re-check
 * pending work inside their own submit handler.
 *
 * The callback is stored in a ref so the window listener subscribes
 * once per enabled-state change instead of every render. While a
 * reauthentication suspension is active (the guard marks the suspended
 * workspace with `data-reauth-suspended`), submission is refused
 * outright — a shortcut must never write behind the overlay.
 */
export function useModEnterSubmit(enabled: boolean, onSubmit: () => void): void {
  const submitRef = React.useRef(onSubmit)
  React.useEffect(() => {
    submitRef.current = onSubmit
  }, [onSubmit])

  React.useEffect(() => {
    if (!enabled) return
    const handler = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key !== "Enter") return
      if (event.isComposing || event.repeat) return
      if (document.querySelector("[data-reauth-suspended]")) return
      event.preventDefault()
      submitRef.current()
    }
    window.addEventListener("keydown", handler)
    return () => window.removeEventListener("keydown", handler)
  }, [enabled])
}
