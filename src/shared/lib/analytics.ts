import posthog from 'posthog-js'
import { isRouteErrorResponse } from 'react-router'

/**
 * Single reporting point for errors React and the router catch (and so
 * never reach PostHog's window-level exception autocapture). Used by the
 * router's `onError` and the app-level boundary. No-op when PostHog is
 * not initialized; route responses such as 404s are not errors.
 */
export function reportUnhandledError(error: unknown) {
  if (!posthog.__loaded) return
  if (isRouteErrorResponse(error)) return
  posthog.captureException(error)
}

/**
 * Dedicated PostHog log export. Only lines emitted through this helper are
 * sent to PostHog Logs; the app's console output and other loggers are not.
 * Attributes must be ids, counts, enums or flags — never PII or clinical data.
 * No-op when PostHog is not initialized.
 */
export function logEvent(
  level: 'info' | 'warn' | 'error',
  message: string,
  attributes?: Record<string, string | number | boolean | null | undefined>,
) {
  if (!posthog.__loaded) return
  try {
    posthog.logger[level](message, attributes)
  } catch {
    // Logging must never break the app's own work.
  }
}

/**
 * Single capture point for product analytics. PostHog is only initialized
 * when a token is configured (see main.tsx), so this is a no-op otherwise.
 * Identity is set once in AuthProvider and persisted by the SDK, so events
 * are attributed automatically.
 *
 * Clinical app: never pass patient names, phones, emails, OP numbers or
 * free-text clinical content as properties — ids, counts, enums and flags only.
 */
export function captureEvent(
  event: string,
  properties?: Record<string, string | number | boolean | null | undefined>,
) {
  if (!posthog.__loaded) return
  try {
    posthog.capture(event, properties)
  } catch {
    // Analytics must never break the app's own work.
  }
}
