/**
 * Ephemeral patient-search context (Phase 11.10 §16).
 *
 * Search terms can identify patients, so they must never enter the URL,
 * history state, or any persistent storage. This module-level value lives
 * only for the SPA session: navigating into a record and back restores the
 * list context, while a reload or new tab starts clean. The 11.9 `?q=`
 * URL approach was removed for exactly this privacy reason.
 */
let currentQuery = ""

export const patientSearchContext = {
  get(): string {
    return currentQuery
  },
  set(query: string): void {
    currentQuery = query
  },
  clear(): void {
    currentQuery = ""
  },
}
