import * as React from "react"

/** True after a short delay, so fast loads never flash a spinner (11.3). */
export function useDelayedFlag(delayMs = 150) {
  const [show, setShow] = React.useState(false)
  React.useEffect(() => {
    const timer = setTimeout(() => setShow(true), delayMs)
    return () => clearTimeout(timer)
  }, [delayMs])
  return show
}
