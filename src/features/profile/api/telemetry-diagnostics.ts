/**
 * Developer diagnostics bridge to the lazy telemetry loader. Lives
 * in the feature API layer because only feature API layers may
 * import infrastructure (arch:check); the UI itself never touches
 * the SDK. Status is capability-only (configured / initialised) —
 * no keys, account, or patient data ever crosses this boundary.
 */
export async function getTelemetryDiagnostics(): Promise<{
  configured: boolean
  initialized: boolean
}> {
  const m = await import("@/infrastructure/posthog")
  return m.getTelemetryStatus()
}

/** Send one generic synthetic test event (no account or patient data). */
export async function sendTelemetryTestEvent(): Promise<boolean> {
  const m = await import("@/infrastructure/posthog")
  return m.captureTestEvent()
}
