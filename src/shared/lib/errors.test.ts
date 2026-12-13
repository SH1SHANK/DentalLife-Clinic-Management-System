import { describe, expect, test } from "vitest"
import { classifyError, safeErrorMessage } from "./errors.ts"

describe("error classification", () => {
  test("maps HTTP statuses to kinds without leaking raw messages", () => {
    expect(classifyError({ status: 401, message: "JWT expired: secret" }).kind).toBe("auth")
    expect(classifyError({ status: 403 }).kind).toBe("authorization")
    expect(classifyError({ status: 404 }).kind).toBe("not-found")
    expect(classifyError({ status: 409 }).kind).toBe("conflict")
    expect(classifyError({ status: 429 }).kind).toBe("rate-limited")
    expect(classifyError({ status: 503 }).kind).toBe("backend-unavailable")
    const safe = safeErrorMessage(new Error("permission denied for table patients at 10.0.0.5"))
    expect(safe).not.toContain("10.0.0.5")
    expect(safe).not.toContain("patients")
  })

  test("recognizes PostgREST codes and network failures", () => {
    expect(classifyError({ code: "42501" }).kind).toBe("authorization")
    expect(classifyError({ code: "PGRST116" }).kind).toBe("not-found")
    expect(classifyError({ code: "23505" }).kind).toBe("conflict")
    expect(classifyError(new TypeError("Failed to fetch")).kind).toBe("backend-unavailable")
    expect(classifyError(new Error("Request timeout after 30s")).kind).toBe("timeout")
  })

  test("file-operation context reclassifies transfer failures", () => {
    expect(classifyError(new Error("storage upload failed"), { fileOperation: true }).kind).toBe("file-failure")
    expect(classifyError(new TypeError("Failed to fetch"), { fileOperation: true }).kind).toBe("file-failure")
  })

  test("retryable flags: safe reads retry, conflicts/uncertain never blind-retry", () => {
    expect(classifyError({ status: 503 }).retryable).toBe(true)
    expect(classifyError({ status: 429 }).retryable).toBe(true)
    expect(classifyError({ status: 409 }).retryable).toBe(false)
    expect(classifyError({ status: 401 }).retryable).toBe(false)
  })

  test("unknown errors collapse to a generic unexpected message", () => {
    const classified = classifyError(new Error("boom at /internal/path"))
    expect(classified.kind).toBe("unexpected")
    expect(classified.message).not.toContain("boom")
  })
})
