import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  haptic,
  hapticsSupported,
  isHapticsEnabled,
  setHapticsEnabled,
} from "./haptics"

describe("haptics", () => {
  const vibrate = vi.fn(() => true)

  beforeEach(() => {
    localStorage.clear()
    vibrate.mockClear()
    Object.defineProperty(navigator, "vibrate", {
      value: vibrate,
      configurable: true,
    })
  })

  afterEach(() => {
    // @ts-expect-error test cleanup
    delete navigator.vibrate
  })

  it("reports support only when the Vibration API exists", () => {
    expect(hapticsSupported()).toBe(true)
  })

  it("fires the semantic pattern once, then rate-limits repeats", () => {
    expect(haptic("confirm")).toBe(true)
    expect(vibrate).toHaveBeenCalledWith(14)
    expect(haptic("selection")).toBe(false)
    expect(vibrate).toHaveBeenCalledTimes(1)
  })

  it("respects the disable preference", () => {
    setHapticsEnabled(false)
    expect(isHapticsEnabled()).toBe(false)
    expect(haptic("confirm")).toBe(false)
    expect(vibrate).not.toHaveBeenCalled()
  })

  it("is a silent no-op when unsupported", () => {
    // @ts-expect-error simulate unsupported platform
    delete navigator.vibrate
    expect(hapticsSupported()).toBe(false)
    expect(haptic("error")).toBe(false)
  })
})
