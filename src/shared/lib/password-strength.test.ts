import { describe, expect, test } from "vitest"
import { estimatePasswordStrength } from "./password-strength"

describe("password strength estimator", () => {
  test("empty password is level 0 with no guidance", () => {
    const result = estimatePasswordStrength("")
    expect(result.level).toBe(0)
    expect(result.guidance).toBe("")
  })

  test("short passwords are Weak regardless of variety", () => {
    const short = estimatePasswordStrength("Ab1!")
    expect(short.level).toBe(1)
    expect(short.label).toBe("Weak")
    expect(short.guidance).toMatch(/more characters/i)
  })

  test("common passwords are Weak with a predictability warning", () => {
    for (const pw of ["password", "Password123", "qwerty123", "12345678"]) {
      const result = estimatePasswordStrength(pw)
      expect(result.level, pw).toBe(1)
      expect(result.guidance).toMatch(/common password/i)
    }
  })

  test("repeats and sequences are penalized below their length suggests", () => {
    expect(estimatePasswordStrength("aaaaaaaaaaaa").level).toBe(1)
    expect(estimatePasswordStrength("abcabcabcabc").level).toBeLessThanOrEqual(2)
    expect(estimatePasswordStrength("abcd1234abcd").level).toBeLessThanOrEqual(3)
    expect(estimatePasswordStrength("abcd1234abcd").guidance).toMatch(/Sequential|patterns/i)
  })

  test("dictionary words dampen otherwise long passwords", () => {
    const result = estimatePasswordStrength("DentalClinic2024!")
    expect(result.level).toBeLessThanOrEqual(3)
    expect(result.guidance).toMatch(/Everyday words|predictable/i)
  })

  test("variety and length increase the level", () => {
    const fair = estimatePasswordStrength("riverstone42")
    const strong = estimatePasswordStrength("Tr7!kQ9#mZ2x")
    expect(strong.level).toBeGreaterThanOrEqual(3)
    expect(strong.level).toBeGreaterThan(fair.level)
  })

  test("a long passphrase can reach Excellent with unique-password guidance", () => {
    const result = estimatePasswordStrength("correct-horse-battery-staple")
    expect(result.level).toBe(4)
    expect(result.label).toBe("Excellent")
    expect(result.guidance).toMatch(/unique to DentalLife/i)
  })

  test("labels follow the four-level scale", () => {
    expect(estimatePasswordStrength("aB3!x").label).toBe("Weak")
    expect(estimatePasswordStrength("Tr7!kQ9#").label).toBe("Strong")
  })
})
