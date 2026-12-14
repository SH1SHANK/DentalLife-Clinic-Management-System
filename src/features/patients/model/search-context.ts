/**
 * Ephemeral patient-directory context (Phase 11.10 §16, extended 13.6.2+).
 *
 * Search terms can identify patients, so they must never enter the URL,
 * history state, or any persistent storage. This module-level value lives
 * only for the SPA session: navigating into a record and back restores the
 * list context (query, filters, sort, page — all non-sensitive workflow
 * state), while a reload or new tab starts clean.
 */
export interface PatientDirectoryState {
  query: string
  quickFilter: "all" | "recent" | "upcoming" | "active"
  sex: string
  regFrom: string
  regTo: string
  ageMin: string
  ageMax: string
  lastVisitFrom: string
  lastVisitTo: string
  pastDueOnly: boolean
  noVisitsOnly: boolean
  sortColumn: string
  sortDir: "asc" | "desc"
  page: number
  pageSize: number
}

const DEFAULT_STATE: PatientDirectoryState = {
  query: "",
  quickFilter: "all",
  sex: "any",
  regFrom: "",
  regTo: "",
  ageMin: "",
  ageMax: "",
  lastVisitFrom: "",
  lastVisitTo: "",
  pastDueOnly: false,
  noVisitsOnly: false,
  sortColumn: "updated_at",
  sortDir: "desc",
  page: 0,
  pageSize: 25,
}

let currentState: PatientDirectoryState = { ...DEFAULT_STATE }

export const patientSearchContext = {
  get(): string {
    return currentState.query
  },
  set(query: string): void {
    currentState = { ...currentState, query }
  },
  clear(): void {
    currentState = { ...DEFAULT_STATE }
  },
  getState(): PatientDirectoryState {
    return currentState
  },
  setState(patch: Partial<PatientDirectoryState>): void {
    currentState = { ...currentState, ...patch }
  },
}
