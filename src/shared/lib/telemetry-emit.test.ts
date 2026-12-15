import { describe, expect, it, vi } from "vitest"
import {
  FEATURE_FLAGS_EVENT,
  getFeatureFlagServerSnapshot,
  getFeatureFlagSnapshot,
  subscribeFeatureFlags,
} from "./telemetry-emit.ts"

function dispatchFlags(flags: Record<string, unknown>): void {
  window.dispatchEvent(
    new CustomEvent(FEATURE_FLAGS_EVENT, { detail: { flags } }),
  )
}

describe("feature flag cache", () => {
  it("starts empty and referentially stable", () => {
    expect(getFeatureFlagSnapshot()).toEqual({})
    expect(getFeatureFlagSnapshot()).toBe(getFeatureFlagSnapshot())
    expect(getFeatureFlagServerSnapshot()).toEqual({})
  })

  it("applies boolean flag updates and notifies once per change", () => {
    const listener = vi.fn()
    const unsubscribe = subscribeFeatureFlags(listener)
    dispatchFlags({ "guided-discovery-tips": false })
    expect(getFeatureFlagSnapshot()).toEqual({
      "guided-discovery-tips": false,
    })
    expect(listener).toHaveBeenCalledTimes(1)
    const afterFirst = getFeatureFlagSnapshot()
    // Same values again: no identity change, no extra notification.
    dispatchFlags({ "guided-discovery-tips": false })
    expect(getFeatureFlagSnapshot()).toBe(afterFirst)
    expect(listener).toHaveBeenCalledTimes(1)
    unsubscribe()
    dispatchFlags({ "guided-discovery-tips": true })
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it("drops non-boolean values", () => {
    dispatchFlags({
      "guided-discovery-tips": true,
      other: "yes",
      third: 1,
    })
    expect(getFeatureFlagSnapshot()).toEqual({
      "guided-discovery-tips": true,
    })
  })
})
