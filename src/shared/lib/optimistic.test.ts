import { describe, expect, it } from "vitest"
import { mutationReducer, type MutationState } from "./optimistic"

const idle: MutationState = { kind: "provisional", status: "idle" }

describe("mutationReducer", () => {
  it("idle → pending → confirmed", () => {
    const pending = mutationReducer(idle, { type: "start" })
    expect(pending.status).toBe("pending")
    expect(mutationReducer(pending, { type: "confirmed" }).status).toBe("confirmed")
  })

  it("duplicate start while pending is ignored (duplicate-submit guard)", () => {
    const pending = mutationReducer(idle, { type: "start" })
    expect(mutationReducer(pending, { type: "start" })).toBe(pending)
  })

  it("network error after submit becomes uncertain, never failed/confirmed", () => {
    const pending = mutationReducer(idle, { type: "start" })
    const uncertain = mutationReducer(pending, { type: "network-error" })
    expect(uncertain.status).toBe("uncertain")
    expect(mutationReducer(uncertain, { type: "resolved-confirmed" }).status).toBe("confirmed")
    expect(mutationReducer(uncertain, { type: "resolved-failed" }).status).toBe("failed")
  })

  it("server failure from pending is failed; stray events are ignored", () => {
    const pending = mutationReducer(idle, { type: "start" })
    expect(mutationReducer(pending, { type: "failed" }).status).toBe("failed")
    expect(mutationReducer(idle, { type: "confirmed" })).toBe(idle)
    expect(mutationReducer(idle, { type: "network-error" })).toBe(idle)
  })

  it("reset returns to idle from any state", () => {
    const pending = mutationReducer(idle, { type: "start" })
    expect(mutationReducer(pending, { type: "reset" }).status).toBe("idle")
  })
})
