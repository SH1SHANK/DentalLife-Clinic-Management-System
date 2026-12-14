import { describe, expect, test } from "vitest"
import { classifyError } from "./error-kind"

describe("error classification", () => {
  test("maps HTTP statuses to kinds", () => {
    expect(classifyError({ status: 400 }).kind).toBe("invalid_request")
    expect(classifyError({ status: 401 }).kind).toBe("unauthorized")
    expect(classifyError({ status: 403 }).kind).toBe("forbidden")
    expect(classifyError({ status: 404 }).kind).toBe("not_found")
    expect(classifyError({ status: 409 }).kind).toBe("conflict")
    expect(classifyError({ status: 429 }).kind).toBe("rate_limited")
    expect(classifyError({ status: 500 }).kind).toBe("server")
    expect(classifyError({ status: 502 }).kind).toBe("unavailable")
    expect(classifyError({ status: 503 }).kind).toBe("unavailable")
  })

  test("detects failed dynamic imports before status handling", () => {
    const err = new TypeError("Failed to fetch dynamically imported module: https://x/assets/AppLayout-abc.js")
    expect(classifyError(err).kind).toBe("failed_import")
  })

  test("detects expired sessions from JWT/PostgREST signals", () => {
    expect(classifyError(new Error("JWT expired")).kind).toBe("session_expired")
    expect(classifyError({ status: 401, message: "Session expired" }).kind).toBe("session_expired")
  })

  test("offline flag wins over other signals", () => {
    expect(classifyError(new TypeError("Failed to fetch"), { online: false }).kind).toBe("offline")
  })

  test("network failures and conflicts are recognized from messages", () => {
    expect(classifyError(new TypeError("Failed to fetch")).kind).toBe("network")
    expect(classifyError(new Error("duplicate key value violates unique constraint")).kind).toBe("conflict")
  })

  test("unknown errors fall back to render with calm copy", () => {
    const result = classifyError(new Error("object is not a function"))
    expect(result.kind).toBe("render")
    expect(result.title).toMatch(/couldn't load/i)
    expect(result.code).toBe("RENDER_ERROR")
  })

  test("404 copy is the detour variant", () => {
    const result = classifyError({ status: 404 })
    expect(result.title).toMatch(/detour/i)
  })
})
