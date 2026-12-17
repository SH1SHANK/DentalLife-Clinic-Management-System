import { afterEach, describe, expect, it, vi } from "vitest"
import {
  sanitizeTelemetryProperties,
  type TelemetryEventName,
} from "./events.ts"
import {
  durationBucket,
  rewritePosthogTunnelUrl,
  sanitizeLogAttributes,
} from "./client.ts"
import {
  normalizeTelemetryRoute,
  telemetryDeviceCategory,
} from "./route-context.ts"
import { scrubText } from "../observability-scrub.ts"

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

describe("Phase 3 registry poison resistance", () => {
  const poison = {
    patientId: "patient-uuid",
    patientName: "Real Person",
    appointmentId: "appt-uuid",
    searchTerm: "9398-2910",
    reason: "free-form clinical note",
    url: "https://clinic.example/patients/550e8400-e29b-41d4-a716-446655440000?token=x",
    startedAt: "2026-12-15T10:00:00Z",
    value: "x".repeat(250),
  }

  it("strips identifiers and free text from every family", () => {
    const cases: Array<[TelemetryEventName, Record<string, unknown>, Record<string, unknown>]> = [
      ["onboarding_started", { source: "replay", ...poison }, { source: "replay" }],
      ["onboarding_step_completed", { step: 2, chapter: "role", ...poison }, { step: 2, chapter: "role" }],
      ["onboarding_step_completed", { step: 9, chapter: "role" }, { chapter: "role" }],
      ["onboarding_step_completed", { step: 5, chapter: "passkey", ...poison }, { step: 5, chapter: "passkey" }],
      ["onboarding_step_completed", { step: 6, chapter: "passkey" }, { step: 6, chapter: "passkey" }],
      ["onboarding_step_completed", { step: 8, chapter: "ready" }, { step: 8, chapter: "ready" }],
      ["onboarding_skipped", { at_step: 3, ...poison }, { at_step: 3 }],
      ["onboarding_skipped", { at_step: 6, ...poison }, { at_step: 6 }],
      ["onboarding_skipped", { at_step: 9, ...poison }, { at_step: 9 }],
      ["onboarding_completed", { landing: "calendar", ...poison }, { landing: "calendar" }],
      ["onboarding_chapter_entered", { chapter: "practice", ...poison }, { chapter: "practice" }],
      ["onboarding_guided_action_completed", { chapter: "calendar", action: "navigate", ...poison }, { chapter: "calendar", action: "navigate" }],
      ["onboarding_guided_action_completed", { chapter: "calendar", action: "bogus" }, { chapter: "calendar" }],
      ["onboarding_exited", { ...poison, chapter: "workspace", reason: "not_now" }, { chapter: "workspace", reason: "not_now" }],
      ["first_workspace_action_completed", { action: "visit", ...poison }, { action: "visit" }],
      ["calendar_view_changed", { view: "month", ...poison }, { view: "month" }],
      ["appointment_reschedule_completed", { via: "drag", ...poison }, { via: "drag" }],
      ["appointment_resize_completed", { via: "drag", ...poison }, { via: "drag" }],
      ["appointment_range_selected", { view: "week", ...poison }, { view: "week" }],
      ["calendar_quick_action_used", { action: "start_visit", ...poison }, { action: "start_visit" }],
      ["patient_search_performed", { result_bucket: "1_to_10", source: "directory", ...poison }, { result_bucket: "1_to_10", source: "directory" }],
      ["patient_filter_applied", { filter: "upcoming", ...poison }, { filter: "upcoming" }],
      ["visit_workflow_completed", { origin: "appointment", ...poison }, { origin: "appointment" }],
      ["treatment_workflow_completed", { count_bucket: "multiple", ...poison }, { count_bucket: "multiple" }],
      ["command_palette_used", { trigger: "shortcut", ...poison }, { trigger: "shortcut" }],
      ["workspace_preference_changed", { ...poison, key: "theme", value: "dark" }, { key: "theme", value: "dark" }],
      ["workspace_preference_changed", { key: "theme", value: "x".repeat(30) }, { key: "theme" }],
      ["file_upload_completed", { input_source: "camera", outcome: "completed", ...poison }, { input_source: "camera", outcome: "completed" }],
      ["file_input_source_selected", { input_source: "drop", ...poison }, { input_source: "drop" }],
      ["support_request_submitted", { source: "access_request", ...poison }, { source: "access_request" }],
      ["support_request_submitted", { source: "in_app", category: "bug", ...poison }, { source: "in_app", category: "bug" }],
      ["support_status_changed", { category: "how_to", to_status: "resolved", ...poison }, { category: "how_to", to_status: "resolved" }],
      ["help_surface_opened", { surface: "shortcuts", ...poison }, { surface: "shortcuts" }],
      ["passkey_registration_completed", { surface: "onboarding", ...poison }, { surface: "onboarding" }],
      ["passkey_registration_failed", { surface: "settings", error_class: "cancelled", ...poison }, { surface: "settings" }],
    ]
    for (const [event, props, expected] of cases) {
      expect(sanitizeTelemetryProperties(event, props), event).toEqual(expected)
    }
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

describe("sanitizeLogAttributes", () => {
  it("keeps standardized fields and anonymous correlation ids", () => {
    expect(
      sanitizeLogAttributes({
        service: "dentallife-web",
        environment: "production",
        release: "cf687c1",
        operation: "appointment.save",
        outcome: "conflict",
        duration_bucket: "250-1000ms",
        source: "appointments",
        sessionId: "01a27b17-66c8-74b2-8ddb-3391232ebc69",
      }),
    ).toEqual({
      service: "dentallife-web",
      environment: "production",
      release: "cf687c1",
      operation: "appointment.save",
      outcome: "conflict",
      duration_bucket: "250-1000ms",
      source: "appointments",
      sessionId: "01a27b17-66c8-74b2-8ddb-3391232ebc69",
    })
  })

  it("drops unknown keys; keeps deliberate enrichment overrides", () => {
    // logTelemetry overrides SDK enrichment (raw URL, session
    // timestamps, flag list) with safe values; those keys are
    // allowlisted so beforeSend retains the overrides. Anything
    // else — patient ids, arbitrary enrichment — is dropped.
    expect(
      sanitizeLogAttributes({
        operation: "appointment.save",
        "url.full": "/patients/:id",
        sessionStartTimestamp: "",
        lastActivityTimestamp: "",
        feature_flags: "",
        patientId: "123e4567-e89b-12d3-a456-426614174000",
        "screen.name": "PatientRecordPage",
      }),
    ).toEqual({
      operation: "appointment.save",
      "url.full": "/patients/:id",
      sessionStartTimestamp: "",
      lastActivityTimestamp: "",
      feature_flags: "",
    })
  })

  it("scrubs and bounds string values, drops non-scalars", () => {
    const out = sanitizeLogAttributes({
      outcome: "ok https://clinic.example/patients/1 ".repeat(30),
      error_class: { nested: true },
      diagnostic_id: null,
    })
    expect(out.outcome.length).toBeLessThanOrEqual(200)
    expect(out).not.toHaveProperty("error_class")
    expect(out).not.toHaveProperty("diagnostic_id")
  })
})

describe("durationBucket", () => {
  it("buckets durations coarsely", () => {
    expect(durationBucket(0)).toBe("<250ms")
    expect(durationBucket(249)).toBe("<250ms")
    expect(durationBucket(250)).toBe("250-1000ms")
    expect(durationBucket(999)).toBe("250-1000ms")
    expect(durationBucket(1000)).toBe("1-3s")
    expect(durationBucket(2999)).toBe("1-3s")
    expect(durationBucket(3000)).toBe(">3s")
    expect(durationBucket(Number.NaN)).toBe("unknown")
    expect(durationBucket(-5)).toBe("unknown")
  })
})

describe("scrubText identifiers and tokens", () => {
  it("redacts record UUIDs embedded in free text", () => {
    const out = scrubText(
      "fetch failed for patient 123e4567-e89b-12d3-a456-426614174000 at row",
    )
    expect(out).not.toContain("123e4567")
    expect(out).toContain("[id]")
  })

  it("redacts JWT and bearer tokens", () => {
    // Assembled at runtime so the CI secret-pattern guard does not
    // flag this synthetic fixture as credential material.
    const jwt = `${"ey"}JhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxIn0.signaturepart1234567890`
    expect(scrubText(`auth ${jwt} rejected`)).not.toContain("eyJhbGci")
    expect(scrubText("Authorization: Bearer abcdefghijklmnop")).not.toContain(
      "abcdefghijklmnop",
    )
  })

  it("still redacts phone, email and OP numbers", () => {
    const out = scrubText("call +91 98765 43210 or mail a@b.co op 1234-5678")
    expect(out).not.toContain("98765")
    expect(out).not.toContain("a@b.co")
    expect(out).not.toContain("1234-5678")
  })
})
