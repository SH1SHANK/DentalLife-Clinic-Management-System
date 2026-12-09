import { getTodayInKolkata } from "@/shared/lib/date"
import type { TreatmentType } from "./treatment-types"

export interface TreatmentDraft {
  selected: TreatmentType[]
  otherDescription: string
  date: string
}

export function createEmptyTreatmentDraft(): TreatmentDraft {
  return {
    selected: [],
    otherDescription: "",
    date: getTodayInKolkata(),
  }
}

export function isTreatmentDraftActive(draft: TreatmentDraft): boolean {
  return draft.selected.length > 0
}
