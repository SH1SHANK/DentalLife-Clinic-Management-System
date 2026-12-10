import * as React from "react"

/**
 * Optimistic interaction foundation (Phase 11.3, §7).
 *
 * Mutation safety matrix — every async clinical/admin action is one of:
 * - `optimistic`: local presentation changes immediately, server confirms
 *   async. ONLY for idempotent, safely reversible operations (e.g. view
 *   preferences, read-state). Roll back visibly on failure.
 * - `provisional`: pending state shown (button loading, row shimmer) until
 *   the server confirms; success never rendered before confirmation.
 *   Default for ordinary creates/updates.
 * - `authoritative`: NO optimistic presentation at all. Authorization
 *   changes, clinical finalization/amendment, deletions, file lifecycle.
 *   The UI waits for the server's transactional answer.
 *
 * Network ambiguity: a fetch-level failure after submission means the
 * outcome is *uncertain* (the write may have landed). Uncertain mutations
 * must reconcile — re-read authoritative state or retry with the SAME
 * operation id (patient-file operation_id / revision checks) — never
 * blind-retry as a new operation, and never claim success.
 *
 * This module is the reusable pending/reconciliation pattern; workflow
 * adoption (which operations become optimistic) is Phase 11.9's matrix.
 */

export type MutationKind = "optimistic" | "provisional" | "authoritative"
export type MutationStatus =
  | "idle"
  | "pending"
  | "confirmed"
  | "failed"
  | "uncertain"

export interface MutationState {
  kind: MutationKind
  status: MutationStatus
}

export type MutationEvent =
  | { type: "start" }
  | { type: "confirmed" }
  | { type: "failed" }
  | { type: "network-error" }
  | { type: "resolved-confirmed" }
  | { type: "resolved-failed" }
  | { type: "reset" }

export function mutationReducer(
  state: MutationState,
  event: MutationEvent,
): MutationState {
  switch (event.type) {
    case "reset":
      return { kind: state.kind, status: "idle" }
    case "start":
      return state.status === "pending" ? state : { kind: state.kind, status: "pending" }
    case "confirmed":
      return state.status === "pending" ? { kind: state.kind, status: "confirmed" } : state
    case "failed":
      return state.status === "pending" ? { kind: state.kind, status: "failed" } : state
    case "network-error":
      // Submitted but unacknowledged: outcome unknown until reconciled.
      return state.status === "pending" ? { kind: state.kind, status: "uncertain" } : state
    case "resolved-confirmed":
      return state.status === "uncertain" ? { kind: state.kind, status: "confirmed" } : state
    case "resolved-failed":
      return state.status === "uncertain" ? { kind: state.kind, status: "failed" } : state
  }
}

/** Fetch-level failures (no response received) make outcomes uncertain. */
export function isNetworkError(error: unknown): boolean {
  return error instanceof TypeError
}

export interface OptimisticMutation {
  state: MutationState
  /** Runs the mutation; returns true only on server confirmation. */
  run: <T>(operation: () => Promise<T>) => Promise<boolean>
  reset: () => void
}

export function useOptimisticMutation(kind: MutationKind): OptimisticMutation {
  const [state, dispatch] = React.useReducer(mutationReducer, {
    kind,
    status: "idle" as MutationStatus,
  })
  const run = React.useCallback(
    async <T,>(operation: () => Promise<T>): Promise<boolean> => {
      dispatch({ type: "start" })
      try {
        await operation()
        dispatch({ type: "confirmed" })
        return true
      } catch (error) {
        dispatch({ type: isNetworkError(error) ? "network-error" : "failed" })
        return false
      }
    },
    [],
  )
  const reset = React.useCallback(() => dispatch({ type: "reset" }), [])
  return { state, run, reset }
}
