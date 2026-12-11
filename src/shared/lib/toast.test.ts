import { beforeEach, describe, expect, it, vi } from "vitest"

const { success, error, warning, info } = vi.hoisted(() => ({
  success: vi.fn((..._args: unknown[]) => "id"),
  error: vi.fn((..._args: unknown[]) => "id"),
  warning: vi.fn((..._args: unknown[]) => "id"),
  info: vi.fn((..._args: unknown[]) => "id"),
}))
type CallOptions = { id?: unknown; duration?: number }
const optsOf = (fn: typeof success, i: number) =>
  (fn.mock.calls[i] as unknown[])[1] as CallOptions

vi.mock("sonner", () => ({
  toast: {
    success,
    error,
    warning,
    info,
    dismiss: vi.fn(),
  },
}))

import { notifyError, notifySuccess } from "./toast"

describe("toast dedupe and durations", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("reuses the same id for identical messages inside the window", () => {
    notifySuccess("Saved")
    notifySuccess("Saved")
    notifySuccess("Saved")
    const ids = success.mock.calls.map((_, i) => optsOf(success, i).id)
    expect(ids[0]).toBe(ids[1])
    expect(ids[1]).toBe(ids[2])
  })

  it("uses distinct ids for distinct messages", () => {
    notifySuccess("Saved")
    notifySuccess("Archived")
    const ids = success.mock.calls.map((_, i) => optsOf(success, i).id)
    expect(ids[0]).not.toBe(ids[1])
  })

  it("keeps actionable errors persistent and successes brief", () => {
    notifyError("Could not save. Please try again.")
    notifySuccess("Done")
    expect(optsOf(error, 0)).toMatchObject({ duration: Infinity })
    expect(optsOf(success, success.mock.calls.length - 1)).toMatchObject({
      duration: 4000,
    })
  })

  it("honours an explicit operation id for updates", () => {
    notifySuccess("Saving…", { id: "op-1" })
    notifySuccess("Saved", { id: "op-1" })
    const ids = success.mock.calls.map((_, i) => optsOf(success, i).id)
    expect(ids).toEqual(["op-1", "op-1"])
  })
})
