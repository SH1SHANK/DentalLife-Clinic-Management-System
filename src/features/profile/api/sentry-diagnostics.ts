/**
 * Developer diagnostics bridge to the lazy Sentry loader. Lives in the
 * feature API layer because only feature API layers may import
 * infrastructure (arch:check); the UI itself never touches the SDK.
 * Status is capability-only (configured / initialised) — no DSN,
 * account, or patient data ever crosses this boundary.
 */
export async function getSentryDiagnostics(): Promise<{
  configured: boolean
  initialized: boolean
}> {
  const m = await import("@/infrastructure/sentry")
  return m.getSentryStatus()
}

/** Send one generic test event (no account or patient data). */
export async function sendSentryTestEvent(): Promise<boolean> {
  const m = await import("@/infrastructure/sentry")
  return m.captureTestEvent()
}
