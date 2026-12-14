import { useEffect, useState } from "react"
import { estimatePasswordStrength, type PasswordStrength } from "./password-strength"

/**
 * Debounced async password-strength hook. The 150 ms debounce keeps
 * zxcvbn off every keystroke burst, and the stale flag discards
 * out-of-order results (a slow first dictionary load must never
 * overwrite a newer evaluation). On chunk-load failure the result is
 * null and callers render no meter — the form stays fully usable.
 */
export function usePasswordStrength(
  password: string,
  userInputs: string[] = [],
): PasswordStrength | null {
  const [result, setResult] = useState<PasswordStrength | null>(null)
  const key = userInputs.join("\u0000")

  useEffect(() => {
    let stale = false
    const timer = setTimeout(() => {
      const inputs = key ? key.split("\u0000") : []
      estimatePasswordStrength(password, inputs)
        .then((r) => {
          if (!stale) setResult(r)
        })
        .catch(() => {
          if (!stale) setResult(null)
        })
    }, 150)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [password, key])

  return result
}
