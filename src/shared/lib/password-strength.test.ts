import { describe, expect, it } from "vitest"
import { estimatePasswordStrength as est } from "./password-strength"

describe("zxcvbn password estimator", () => {
  it.each(["Password1!", "p@ssw0rd2026!", "abcabcabcabc", "qwertyuiop123"])(
    "%s is not above Fair",
    async (pw) => {
      expect((await est(pw)).level).toBeLessThanOrEqual(2)
    },
  )

  it("penalizes user context (email/name inside the password)", async () => {
    const without = await est("shashankmergu1")
    const withEmail = await est("shashankmergu1", ["shashankmergu@gmail.com"])
    expect(withEmail.level).toBeLessThanOrEqual(without.level)
    expect(withEmail.level).toBeLessThanOrEqual(2)
  })

  it("rates a long random passphrase Excellent", async () => {
    const result = await est("ember-quartz-lantern-voyage-pylon")
    expect(result.level).toBe(4)
    expect(result.label).toBe("Excellent")
  })

  it("empty input is level 0 with no guidance", async () => {
    const result = await est("")
    expect(result.level).toBe(0)
    expect(result.guidance).toBe("")
  })

  it("short passwords stay Weak with length guidance", async () => {
    const result = await est("Ab1!x")
    expect(result.level).toBe(1)
    expect(result.label).toBe("Weak")
  })

  it("common passwords get a warning, strong ones get suggestions or none", async () => {
    const common = await est("password")
    expect(common.level).toBe(1)
    expect(common.guidance.length).toBeGreaterThan(0)
    const strong = await est("Tr7!kQ9#mZ2xV4$pL8wq")
    expect(strong.level).toBeGreaterThanOrEqual(3)
  })
})
