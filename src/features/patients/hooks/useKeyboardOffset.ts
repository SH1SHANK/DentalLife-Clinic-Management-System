import * as React from "react"

/**
 * Keeps the sticky form footer above the mobile on-screen keyboard by reading
 * the visual viewport offset. Returns 0 when no keyboard inset is detected.
 */
export function useKeyboardOffset(): number {
  const [offset, setOffset] = React.useState(0)

  React.useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    const update = () => {
      const inset = Math.max(
        0,
        window.innerHeight - viewport.height - viewport.offsetTop,
      )
      setOffset(inset > 80 ? inset : 0)
    }
    viewport.addEventListener("resize", update)
    viewport.addEventListener("scroll", update)
    return () => {
      viewport.removeEventListener("resize", update)
      viewport.removeEventListener("scroll", update)
    }
  }, [])

  return offset
}
