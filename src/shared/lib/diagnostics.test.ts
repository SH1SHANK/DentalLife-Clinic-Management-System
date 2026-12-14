import { describe, expect, test } from "vitest"
import { classifyError } from "./error-kind"
import { buildDiagnosticReport, sanitizeRoutePattern, scrubDiagnosticText } from "./diagnostics"

describe("diagnostic sanitization", () => {
  test("route patterns strip query, hash, ids, OP numbers and emails", () => {
    expect(sanitizeRoutePattern("/patients/2026-0501?token=abc123#frag")).toBe("/patients/:op")
    expect(sanitizeRoutePattern("/patients/3f9c2a1e-1234-4abc-8def-0123456789ab/visits")).toBe("/patients/:id/visits")
    expect(sanitizeRoutePattern("/invite/accept?token=" + "a".repeat(64))).toBe("/invite/accept")
    expect(sanitizeRoutePattern("/team?email=a@b.com")).toBe("/team")
  })

  test("scrubbed text removes emails, uuids and long tokens", () => {
    const fakeToken = ["eyJ", "hbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9"].join("")
    const out = scrubDiagnosticText(`failed for priya@example.com token ${fakeToken} 3f9c2a1e-1234-4abc-8def-0123456789ab`)
    expect(out).not.toContain("priya@example.com")
    expect(out).not.toContain(fakeToken)
    expect(out).not.toContain("3f9c2a1e")
    expect(out).toContain("[redacted]")
  })

  test("report contains only allowlisted fields", () => {
    const classified = classifyError({ status: 503 })
    const report = buildDiagnosticReport({
      classified,
      message: "upstream timeout for request 3f9c2a1e-1234-4abc-8def-0123456789ab patient Lakshmi",
      requestId: "req-abc",
      route: "/patients/2026-0501?access_token=secret",
    }, { swState: "controlling" })
    expect(report).toContain("Error: SERVICE_UNAVAILABLE")
    expect(report).toContain("HTTP status: 503")
    expect(report).toContain("Route: /patients/:op")
    expect(report).not.toContain("access_token")
    expect(report).not.toContain("2026-0501")
    expect(report).not.toContain("3f9c2a1e")
    expect(report).toContain("Service worker: controlling")
  })
})
