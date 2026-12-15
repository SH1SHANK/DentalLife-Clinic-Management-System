import { afterEach, describe, expect, it, vi } from "vitest"
import { sanitizeTelemetryProperties } from "./events.ts"
import { rewritePosthogTunnelUrl } from "./client.ts"
import {
  normalizeTelemetryRoute,
  telemetryDeviceCategory,
} from "./route-context.ts"

describe("sanitizeTelemetryProperties", () => {
  it("keeps approved properties with valid values", () => {
    expect(
      sanitizeTelemetryProperties("foundation_synthetic_check", {
        source: "phase1-verification",
      }),
    ).toEqual({ source: "phase1-verification" })
  })

  it("drops unapproved keys instead of scrubbing them", () => {
    expect(
      sanitizeTelemetryProperties("foundation_synthetic_check", {
        source: "phase1-verification",
        userId: "123",
        patientName: "Example",
        $current_url: "https://clinic.example/patients/abc?token=x",
      } as Record<string, unknown>),
    ).toEqual({ source: "phase1-verification" })
  })

  it("drops enum mismatches and wrong types", () => {
    expect(
      sanitizeTelemetryProperties("foundation_synthetic_check", {
        source: "something-else",
      } as Record<string, unknown>),
    ).toEqual({})
    expect(
      sanitizeTelemetryProperties("foundation_synthetic_check", {
        source: 42,
      } as Record<string, unknown>),
    ).toEqual({})
  })

  it("drops overlong strings and non-finite numbers", () => {
    const long = "x".repeat(201)
    expect(
      sanitizeTelemetryProperties("foundation_synthetic_check", {
        source: long,
      } as Record<string, unknown>),
    ).toEqual({})
  })
})

describe("rewritePosthogTunnelUrl", () => {
  it("rewrites only the tunnel ingestion path with trailing slash", () => {
    expect(
      rewritePosthogTunnelUrl(
        "https://ivux.supabase.co/functions/v1/posthog-tunnel/i/v0/e/?retry_count=1",
      ),
    ).toBe(
      "https://ivux.supabase.co/functions/v1/posthog-tunnel/i/v0/e?retry_count=1",
    )
    expect(
      rewritePosthogTunnelUrl(
        "https://ivux.supabase.co/functions/v1/posthog-tunnel/flags/?v=4",
      ),
    ).toBe(
      "https://ivux.supabase.co/functions/v1/posthog-tunnel/flags/?v=4",
    )
    expect(
      rewritePosthogTunnelUrl("https://us.i.posthog.com/i/v0/e/"),
    ).toBe("https://us.i.posthog.com/i/v0/e/")
  })
})

describe("normalizeTelemetryRoute", () => {
  it("maps known routes to their templates", () => {
    expect(normalizeTelemetryRoute("/today")).toBe("/today")
    expect(normalizeTelemetryRoute("/patients/new")).toBe("/patients/new")
    expect(normalizeTelemetryRoute("/calendar")).toBe("/calendar")
    expect(normalizeTelemetryRoute("/welcome")).toBe("/welcome")
  })

  it("replaces record ids with the :id template", () => {
    const uuid = "550e8400-e29b-41d4-a716-446655440000"
    expect(normalizeTelemetryRoute(`/patients/${uuid}`)).toBe("/patients/:id")
    expect(normalizeTelemetryRoute(`/patients/${uuid}/edit`)).toBe(
      "/patients/:id/edit",
    )
  })

  it("strips query string and hash", () => {
    expect(normalizeTelemetryRoute("/patients?search=9398-2910")).toBe(
      "/patients",
    )
    expect(normalizeTelemetryRoute("/today#section")).toBe("/today")
  })

  it("collapses identifier-like segments on unknown paths", () => {
    expect(normalizeTelemetryRoute("/patients/9398-2910")).toBe("/patients/:id")
    expect(normalizeTelemetryRoute("/mystery/550e8400-e29b-41d4-a716-446655440000")).toBe(
      "/:segment/:id",
    )
    expect(normalizeTelemetryRoute("/")).toBe("/")
  })
})

describe("telemetryDeviceCategory", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("buckets by width and pointer type", () => {
    vi.stubGlobal("window", {
      innerWidth: 390,
      matchMedia: () => ({ matches: true }),
    })
    expect(telemetryDeviceCategory()).toBe("mobile")

    vi.stubGlobal("window", {
      innerWidth: 820,
      matchMedia: () => ({ matches: true }),
    })
    expect(telemetryDeviceCategory()).toBe("tablet")

    vi.stubGlobal("window", {
      innerWidth: 1440,
      matchMedia: () => ({ matches: false }),
    })
    expect(telemetryDeviceCategory()).toBe("desktop")
  })
})
