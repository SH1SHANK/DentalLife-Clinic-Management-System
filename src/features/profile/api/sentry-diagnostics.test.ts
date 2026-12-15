import { describe, expect, test } from "vitest"
import {
  getSentryDiagnostics,
  sendSentryTestEvent,
} from "./sentry-diagnostics.ts"

describe("sentry diagnostics", () => {
  test("stays inert in test mode regardless of local DSN env", async () => {
    const status = await getSentryDiagnostics()
    expect(status.initialized).toBe(false)
    expect(typeof status.configured).toBe("boolean")
    await expect(sendSentryTestEvent()).resolves.toBe(false)
  })
})
