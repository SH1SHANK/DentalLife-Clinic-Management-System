import * as React from "react"
import {
  createEmptyTreatmentDraft,
  isTreatmentDraftActive,
  type TreatmentDraft,
} from "../model/treatment-draft"

export interface TreatmentDraftController {
  draft: TreatmentDraft
  isActive: boolean
  setDraft: (draft: TreatmentDraft) => void
  reset: () => void
}

/**
 * The single owner of the in-progress treatment draft. The section is
 * controlled by this state, so there is no parallel copy to keep in sync.
 */
export function useTreatmentDraft(): TreatmentDraftController {
  const [draft, setDraft] = React.useState<TreatmentDraft>(
    createEmptyTreatmentDraft,
  )

  const reset = React.useCallback(() => {
    setDraft(createEmptyTreatmentDraft())
  }, [])

  return { draft, isActive: isTreatmentDraftActive(draft), setDraft, reset }
}
