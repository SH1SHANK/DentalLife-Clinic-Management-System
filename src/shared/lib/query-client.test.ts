import { describe, expect, test } from "vitest"
import {
  isNonRetryableError,
  isRetryableError,
  retryDelay,
  shouldRetry,
} from "./query-client.ts"

describe("server-state retry policy", () => {
  test("never retries permanent auth/validation failures", () => {
    for (const status of [400, 401, 403, 404, 409, 422]) {
      expect(isNonRetryableError({ status })).toBe(true)
      expect(isRetryableError({ status })).toBe(false)
      expect(shouldRetry(0, { status })).toBe(false)
    }
  })

  test("retries transient 5xx, 429 and network TypeErrors with a bound", () => {
    expect(isRetryableError({ status: 500 })).toBe(true)
    expect(isRetryableError({ status: 429 })).toBe(true)
    expect(isRetryableError(new TypeError("Failed to fetch"))).toBe(true)
    expect(shouldRetry(0, { status: 503 })).toBe(true)
    expect(shouldRetry(1, { status: 503 })).toBe(true)
    expect(shouldRetry(2, { status: 503 })).toBe(false)
  })

  test("honors Retry-After and applies bounded exponential backoff with jitter", () => {
    const withHeader = { status: 429, headers: { "retry-after": "2" } }
    expect(retryDelay(0, withHeader)).toBe(2000)
    const capped = retryDelay(0, { status: 429, headers: { "retry-after": "999" } })
    expect(capped).toBeLessThanOrEqual(30_000)
    for (let i = 0; i < 20; i++) {
      const delay = retryDelay(1, { status: 500 })
      expect(delay).toBeGreaterThanOrEqual(100)
      expect(delay).toBeLessThanOrEqual(400)
    }
  })
})
