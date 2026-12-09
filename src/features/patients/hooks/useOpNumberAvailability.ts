import * as React from "react"
import { checkOpAvailability, type OpConflict } from "../api/patients"

/**
 * OP-number availability with a stale-response guard: only the most recent
 * blur check may update the conflict, so a slow earlier request cannot
 * overwrite a newer answer.
 */
export function useOpNumberAvailability(options: {
  patientId?: string
  enabled: boolean
}) {
  const { patientId, enabled } = options
  const [conflict, setConflict] = React.useState<OpConflict | null>(null)
  const requestRef = React.useRef(0)

  const check = React.useCallback(
    async (opNumber: string): Promise<OpConflict | null> => {
      if (!enabled) return null
      const requestId = ++requestRef.current
      try {
        const result = await checkOpAvailability(opNumber, patientId)
        if (requestId !== requestRef.current) return null
        setConflict(result)
        return result
      } catch {
        if (requestId === requestRef.current) setConflict(null)
        return null
      }
    },
    [enabled, patientId],
  )

  return { conflict, check, setConflict }
}
