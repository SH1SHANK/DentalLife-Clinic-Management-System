import { describe, expect, test } from "vitest"
import { safeReturnPath } from "./return-to.ts"

describe("safeReturnPath", () => {
  test("accepts same-origin deep paths", () => {
    expect(safeReturnPath("/patients/abc-123?tab=visits")).toBe(
      "/patients/abc-123?tab=visits",
    )
    expect(safeReturnPath("/calendar")).toBe("/calendar")
  })

  test("rejects external, protocol-relative and auth-owned paths", () => {
    expect(safeReturnPath("//evil.example/steal")).toBeNull()
    expect(safeReturnPath("https://evil.example/phish")).toBeNull()
    expect(safeReturnPath("/login")).toBeNull()
    expect(safeReturnPath("/invite/accept?token=x")).toBeNull()
    expect(safeReturnPath("/reset-password")).toBeNull()
    expect(safeReturnPath("/request-access")).toBeNull()
    expect(safeReturnPath("patients/relative")).toBeNull()
    expect(safeReturnPath("/white space")).toBeNull()
    expect(safeReturnPath("/\\evil.com/phish")).toBeNull()
    expect(safeReturnPath("/%2fevil.com/phish")).toBeNull()
    expect(safeReturnPath("/%5Cevil.com/phish")).toBeNull()
  })
})
