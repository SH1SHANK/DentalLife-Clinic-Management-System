import { describe, expect, test } from "vitest"
import { passwordStrength } from "./password-strength.ts"

describe("passwordStrength (advisory only)", () => {
  test("empty and short passwords are level 0/1 and fail the enforced rule", () => {
    expect(passwordStrength("").level).toBe(0)
    const short = passwordStrength("abc123")
    expect(short.level).toBe(1)
    expect(short.label).toBe("Too short")
    expect(short.rules.find((r) => r.id === "length")?.satisfied).toBe(false)
    expect(short.rules.find((r) => r.id === "length")?.enforced).toBe(true)
  })

  test("8+ chars satisfies the enforced rule at Fair minimum", () => {
    const result = passwordStrength("password")
    expect(result.rules[0].satisfied).toBe(true)
    expect(result.level).toBeGreaterThanOrEqual(2)
  })

  test("variety and length increase the level", () => {
    const fair = passwordStrength("password1")
    const good = passwordStrength("Password1")
    const strong = passwordStrength("Password123!")
    expect(good.level).toBeGreaterThan(fair.level)
    expect(strong.level).toBe(4)
    expect(strong.label).toBe("Strong")
    expect(strong.rules.every((r) => r.satisfied)).toBe(true)
  })

  test("long passwords reach Good even with one character class", () => {
    const result = passwordStrength("correcthorsebatterystaple")
    expect(result.level).toBeGreaterThanOrEqual(3)
  })
})
