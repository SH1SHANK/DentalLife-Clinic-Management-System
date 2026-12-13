import { beforeEach, describe, expect, it } from "vitest"
import {
  detectPlatform,
  dismissInstallPrompt,
  isInstallDismissed,
} from "./install"

describe("install platform detection", () => {
  it("detects iPhone and iPadOS desktop-UA with touch", () => {
    expect(detectPlatform("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)", 5)).toBe("ios")
    expect(detectPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5)).toBe("ios")
    expect(detectPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0)).toBe("desktop")
  })

  it("detects Android and desktop", () => {
    expect(detectPlatform("Mozilla/5.0 (Linux; Android 14; Pixel)", 5)).toBe("android")
    expect(detectPlatform("Mozilla/5.0 (Windows NT 10.0; Win64; x64)", 0)).toBe("desktop")
  })
})

describe("install dismissal preference", () => {
  beforeEach(() => localStorage.clear())

  it("defaults to not dismissed and persists dismissal", () => {
    expect(isInstallDismissed()).toBe(false)
    dismissInstallPrompt()
    expect(isInstallDismissed()).toBe(true)
  })

  it("expires after 30 days", () => {
    const now = Date.now()
    localStorage.setItem(
      "dentallife.install-dismissed-at",
      String(now - 31 * 24 * 60 * 60 * 1000),
    )
    expect(isInstallDismissed(now)).toBe(false)
  })
})
