import { isNonRetryableError, isRetryableError } from "./query-client.ts"

/**
 * Mutation outcome classification (Phase 11.7 §9).
 *
 * Lifecycle: idle → pending → confirmed | rejected | uncertain → reconciliation.
 * A thrown network error is *uncertain*: the request may have committed before
 * the connection failed, so blind retry of a non-idempotent mutation is never
 * acceptable. Definitive rejections (validation/auth/conflict statuses) are
 * safe to surface as-is. When offline state proves the request was never
 * transmitted (browser reports offline at dispatch), the outcome is
 * `not-transmitted` and the user can simply submit again later — still never
 * via automatic replay.
 */

export type MutationOutcomeClassification =
  | "confirmed"
  | "rejected"
  | "uncertain"
  | "not-transmitted"

export type ReconciliationResult = "confirmed" | "not-applied" | "unknown"

export type ClinicalMutationResult<T> =
  | { status: "confirmed"; value: T; reconciled: boolean }
  | { status: "rejected"; error: unknown; safeToRetry: boolean }
  | { status: "uncertain"; error: unknown }

export function classifyMutationError(error: unknown): MutationOutcomeClassification {
  if (
    typeof navigator !== "undefined" &&
    navigator.onLine === false &&
    isRetryableError(error)
  ) {
    return "not-transmitted"
  }
  if (isNonRetryableError(error)) return "rejected"
  if (isRetryableError(error)) return "uncertain"
  // Unknown thrown errors after dispatch are treated conservatively.
  return "uncertain"
}

export interface ClinicalMutationSpec<T> {
  /** Durable operation identifier already used by the RPC contract. */
  operationId: string
  execute: () => Promise<T>
  /**
   * Authoritative re-read used when the outcome is uncertain. Returns
   * "confirmed" if the server state shows the operation applied,
   * "not-applied" if it definitively did not, else "unknown".
   */
  reconcile?: () => Promise<ReconciliationResult>
}

/**
 * Runs a clinical mutation with uncertainty reconciliation. The same
 * operationId must be reused across attempts by the caller's RPC contract
 * (idempotency lives server-side); this helper never re-executes blindly.
 */
export async function runClinicalMutation<T>(
  spec: ClinicalMutationSpec<T>,
): Promise<ClinicalMutationResult<T>> {
  void spec.operationId
  try {
    const value = await spec.execute()
    return { status: "confirmed", value, reconciled: false }
  } catch (error) {
    const classification = classifyMutationError(error)
    if (classification === "rejected") {
      return { status: "rejected", error, safeToRetry: true }
    }
    if (classification === "not-transmitted") {
      return { status: "rejected", error, safeToRetry: true }
    }
    if (spec.reconcile) {
      try {
        const outcome = await spec.reconcile()
        if (outcome === "confirmed") {
          // Caller re-reads authoritative state for the value; the mutation
          // itself is not re-run. Value is unavailable here by design.
          return { status: "confirmed", value: undefined as T, reconciled: true }
        }
        if (outcome === "not-applied") {
          return { status: "rejected", error, safeToRetry: true }
        }
      } catch {
        // Reconciliation itself failed: remain uncertain.
      }
    }
    return { status: "uncertain", error }
  }
}
