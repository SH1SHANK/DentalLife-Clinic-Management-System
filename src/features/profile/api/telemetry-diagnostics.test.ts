import { describe, expect, test } from "vitest"
import {
  getTelemetryDiagnostics,
  sendTelemetryTestEvent,
} from "./telemetry-diagnostics.ts"

describe("telemetry diagnostics", () => {
  test("stays inert in test mode regardless of local telemetry env", async () => {
    const status = await getTelemetryDiagnostics()
    expect(status.initialized).toBe(false)
    expect(typeof status.configured).toBe("boolean")
    await expect(sendTelemetryTestEvent()).resolves.toBe(false)
  })
})
