import type { AppointmentStatus, NormalizedAppointment } from "./appointments.ts"

/**
 * Compare-and-restore helpers for optimistic appointment-status patches
 * (Phase 11.10 §16). A rollback must never overwrite a newer successful
 * mutation: restoration only applies to entries that still carry the
 * optimistic value this operation applied. If a later operation changed
 * the entry again, the newer state wins.
 */

export interface AppliedStatusPatch {
  data: NormalizedAppointment[]
  /** The exact object this operation wrote (reference fence, see below). */
  patched: NormalizedAppointment | null
}

export function applyAppointmentStatus(
  data: NormalizedAppointment[],
  appointmentId: string,
  status: AppointmentStatus,
): AppliedStatusPatch {
  let patched: NormalizedAppointment | null = null
  const next = data.map((a) => {
    if (a.id !== appointmentId) return a
    patched = { ...a, status }
    return patched
  })
  return { data: next, patched }
}

/**
 * Rolls back only if the cache still holds the *exact object* this
 * operation applied (reference equality). Value comparison alone is not
 * sufficient: in an A→B→A sequence (scheduled → completed optimistic →
 * scheduled by a newer write → completed authoritative), a value check
 * would false-positive and the older rollback would clobber the newer
 * state. A newer write always replaces the object, fencing this rollback.
 */
export function rollbackAppointmentStatus(
  current: NormalizedAppointment[],
  snapshot: NormalizedAppointment[],
  appointmentId: string,
  patched: NormalizedAppointment | null,
): NormalizedAppointment[] {
  if (!patched) return current
  const snapshotById = new Map(snapshot.map((a) => [a.id, a]))
  return current.map((a) => {
    if (a !== patched) return a // newer state (or untouched) wins
    return snapshotById.get(appointmentId) ?? a
  })
}
