import type { AppointmentStatus, NormalizedAppointment } from "./appointments.ts"

/**
 * Compare-and-restore helpers for optimistic appointment-status patches
 * (Phase 11.10 §16). A rollback must never overwrite a newer successful
 * mutation: restoration only applies to entries that still carry the
 * optimistic value this operation applied. If a later operation changed
 * the entry again, the newer state wins.
 */

export function applyAppointmentStatus(
  data: NormalizedAppointment[],
  appointmentId: string,
  status: AppointmentStatus,
): NormalizedAppointment[] {
  return data.map((a) => (a.id === appointmentId ? { ...a, status } : a))
}

export function rollbackAppointmentStatus(
  current: NormalizedAppointment[],
  snapshot: NormalizedAppointment[],
  appointmentId: string,
  optimisticStatus: AppointmentStatus,
): NormalizedAppointment[] {
  const snapshotById = new Map(snapshot.map((a) => [a.id, a]))
  return current.map((a) => {
    if (a.id !== appointmentId) return a
    if (a.status !== optimisticStatus) return a // newer state wins
    return snapshotById.get(a.id) ?? a
  })
}
