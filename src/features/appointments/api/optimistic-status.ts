import type { AppointmentStatus, NormalizedAppointment } from "./appointments.ts"

/**
 * Operation-ownership fencing for optimistic appointment-status patches
 * (Phase 11.12 §21).
 *
 * Why not object identity: TanStack Query's structural sharing replaces
 * cache objects on write (deeply-equal items are reused, changed items are
 * rebuilt), so a patched object's reference is not stable in the cache —
 * verified against a real QueryClient in optimistic-status.queryclient.test.ts.
 * Value comparison alone is also insufficient (A→B→A sequences false-
 * positive). The reliable fence is *ownership*: each patch operation takes
 * a monotonically increasing generation token for the appointment; a
 * rollback applies only while its token is still the current generation.
 * Any newer patch (including an identical-value one) bumps the generation
 * and fences older rollbacks out.
 */

export interface StatusPatchTracker {
  /** Starts a new patch operation for an appointment; returns its generation. */
  begin(appointmentId: string): number
  /** True while no newer patch operation has superseded `generation`. */
  isCurrent(appointmentId: string, generation: number): boolean
  /**
   * Releases a completed operation's registration (Phase 11.13 §25): call
   * on confirmation so the map cannot grow for the page's lifetime. Only
   * releases when `generation` is still current — releasing a superseded
   * operation is a no-op and never clears a newer operation's ownership.
   */
  release(appointmentId: string, generation: number): void
  /** Live registration count (diagnostics/tests). */
  size(): number
}

export function createStatusPatchTracker(): StatusPatchTracker {
  const generations = new Map<string, number>()
  return {
    begin(appointmentId) {
      const next = (generations.get(appointmentId) ?? 0) + 1
      generations.set(appointmentId, next)
      return next
    },
    isCurrent(appointmentId, generation) {
      return generations.get(appointmentId) === generation
    },
    release(appointmentId, generation) {
      if (generations.get(appointmentId) === generation) {
        generations.delete(appointmentId)
      }
    },
    size() {
      return generations.size
    },
  }
}

export function applyAppointmentStatus(
  data: NormalizedAppointment[],
  appointmentId: string,
  status: AppointmentStatus,
): NormalizedAppointment[] {
  return data.map((a) => (a.id === appointmentId ? { ...a, status } : a))
}

/**
 * Restores snapshot items (by id) — callers must gate this with
 * `tracker.isCurrent(appointmentId, generation)` first.
 */
export function rollbackAppointmentStatus(
  current: NormalizedAppointment[],
  snapshot: NormalizedAppointment[],
  appointmentId: string,
): NormalizedAppointment[] {
  const snapshotById = new Map(snapshot.map((a) => [a.id, a]))
  return current.map((a) => {
    if (a.id !== appointmentId) return a
    return snapshotById.get(a.id) ?? a
  })
}
