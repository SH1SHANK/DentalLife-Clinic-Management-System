import { afterEach, describe, expect, it, vi } from "vitest"

/**
 * Emitter queue behaviour (flag-cache tests were removed with the
 * Good to Know feature in v1.7.0; the pre-ready queue is shared
 * infrastructure and keeps its own coverage here).
 */
describe("telemetry-emit queue", () => {
  afterEach(() => {
    vi.resetModules()
    vi.unstubAllGlobals()
  })

  it("queues events before ready and flushes on TELEMETRY_READY_EVENT", async () => {
    vi.resetModules()
    const emit = await import("./telemetry-emit.ts")
    const seen: unknown[] = []
    const onTelemetry = (event: Event) => {
      seen.push((event as CustomEvent).detail)
    }
    window.addEventListener(emit.TELEMETRY_EVENT, onTelemetry)
    emit.reportTelemetryEvent("onboarding_started", { source: "first_run" })
    expect(seen).toHaveLength(0)
    window.dispatchEvent(new CustomEvent(emit.TELEMETRY_READY_EVENT))
    expect(seen).toHaveLength(1)
    expect(seen[0]).toEqual({
      name: "onboarding_started",
      props: { source: "first_run" },
    })
    window.removeEventListener(emit.TELEMETRY_EVENT, onTelemetry)
  })

  it("dispatches immediately once ready", async () => {
    vi.resetModules()
    const emit = await import("./telemetry-emit.ts")
    window.dispatchEvent(new CustomEvent(emit.TELEMETRY_READY_EVENT))
    const seen: unknown[] = []
    const onLog = (event: Event) => {
      seen.push((event as CustomEvent).detail)
    }
    window.addEventListener(emit.LOG_EVENT, onLog)
    emit.reportLogEvent({ level: "warn", operation: "appointment.save", outcome: "conflict" })
    expect(seen).toEqual([
      { level: "warn", operation: "appointment.save", outcome: "conflict" },
    ])
    window.removeEventListener(emit.LOG_EVENT, onLog)
  })

  it("dedupes repeated reports of the same error object", async () => {
    vi.resetModules()
    const emit = await import("./telemetry-emit.ts")
    const error = new Error("boom")
    const first = emit.reportUiError(error)
    const second = emit.reportUiError(error)
    expect(first).not.toBe("")
    expect(second).toBe(first)
    expect(emit.reportUiError(null)).toBe("")
  })
})
