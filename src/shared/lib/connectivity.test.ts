import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import {
  getConnectivityState,
  reportRequestOutcome,
  resetConnectivity,
  subscribeConnectivity,
} from "./connectivity.ts"

describe("connectivity state model", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    resetConnectivity()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  test("isolated failures degrade, repeated failures mark backend unavailable, success recovers via reconnecting", () => {
    expect(getConnectivityState()).toBe("online")
    reportRequestOutcome("network-failure")
    expect(getConnectivityState()).toBe("degraded")
    reportRequestOutcome("network-failure")
    expect(getConnectivityState()).toBe("backend-unavailable")
    reportRequestOutcome("success")
    expect(getConnectivityState()).toBe("reconnecting")
    vi.advanceTimersByTime(1600)
    expect(getConnectivityState()).toBe("online")
  })

  test("browser offline/online events drive the state without polling", () => {
    const seen: string[] = []
    const unsubscribe = subscribeConnectivity((s) => seen.push(s))
    window.dispatchEvent(new Event("offline"))
    expect(getConnectivityState()).toBe("offline")
    window.dispatchEvent(new Event("online"))
    expect(getConnectivityState()).toBe("reconnecting")
    vi.advanceTimersByTime(1600)
    expect(getConnectivityState()).toBe("online")
    expect(seen).toEqual(["online", "offline", "reconnecting", "online"])
    unsubscribe()
  })

  test("auth expiry is a distinct state", () => {
    reportRequestOutcome("auth-expired")
    expect(getConnectivityState()).toBe("auth-expired")
  })
})
