import { afterEach, describe, expect, test, vi } from "vitest"
import {
  classifyMutationError,
  runClinicalMutation,
} from "./mutation-safety.ts"

describe("mutation safety classification", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  test("definitive rejections are rejected (safe to surface, never auto-retried)", () => {
    expect(classifyMutationError({ status: 409 })).toBe("rejected")
    expect(classifyMutationError({ status: 422 })).toBe("rejected")
    expect(classifyMutationError({ status: 403 })).toBe("rejected")
  })

  test("network failure while the browser is offline was never transmitted", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false)
    expect(classifyMutationError(new TypeError("Failed to fetch"))).toBe(
      "not-transmitted",
    )
  })

  test("network failure while online is uncertain (may have committed)", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true)
    expect(classifyMutationError(new TypeError("Failed to fetch"))).toBe(
      "uncertain",
    )
    expect(classifyMutationError({ status: 503 })).toBe("uncertain")
  })

  test("runClinicalMutation reconciles uncertain outcomes instead of re-executing", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true)
    const execute = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"))

    const confirmed = await runClinicalMutation({
      operationId: "op-1",
      execute,
      reconcile: async () => "confirmed",
    })
    expect(confirmed.status).toBe("confirmed")
    expect(execute).toHaveBeenCalledTimes(1)

    const notApplied = await runClinicalMutation({
      operationId: "op-2",
      execute,
      reconcile: async () => "not-applied",
    })
    expect(notApplied.status).toBe("rejected")

    const unknown = await runClinicalMutation({
      operationId: "op-3",
      execute,
      reconcile: async () => "unknown",
    })
    expect(unknown.status).toBe("uncertain")
    expect(execute).toHaveBeenCalledTimes(3)
  })

  test("runClinicalMutation returns confirmed values on success", async () => {
    const result = await runClinicalMutation({
      operationId: "op-ok",
      execute: async () => 42,
    })
    expect(result).toEqual({ status: "confirmed", value: 42, reconciled: false })
  })
})
