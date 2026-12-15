/**
 * Typed telemetry event registry + allowlist property sanitizer.
 *
 * Privacy contract (docs/POSTHOG.md): app code may only send events
 * declared here, with only the declared properties, validated by
 * type/enum/length. Unapproved keys and invalid values are dropped
 * before capture — arbitrary objects are never scrubbed after the
 * fact. Trusted context (route template, device category) is added
 * by the client wrapper, never by callers.
 */

export interface FoundationSyntheticCheckProps {
  /**
   * Fired automatically once per development session after init so
   * the transmission path can be verified end to end. Never fired
   * in production builds.
   */
  source: "phase1-verification"
}

/** Add new events here as they are approved; Phase 1 ships only this one. */
export interface TelemetryEventMap {
  foundation_synthetic_check: FoundationSyntheticCheckProps
}

export type TelemetryEventName = keyof TelemetryEventMap

type TelemetryPropValue = string | number | boolean

interface TelemetryEventSchema {
  /** Property keys allowed for this event. Everything else is dropped. */
  readonly keys: readonly string[]
  /** String properties restricted to fixed enum values. */
  readonly enums: Readonly<Record<string, readonly string[]>>
}

const TELEMETRY_EVENT_SCHEMAS: Record<TelemetryEventName, TelemetryEventSchema> = {
  foundation_synthetic_check: {
    keys: ["source"],
    enums: { source: ["phase1-verification"] },
  },
}

const MAX_STRING_LENGTH = 200

function isTelemetryPropValue(value: unknown): value is TelemetryPropValue {
  if (typeof value === "boolean") return true
  if (typeof value === "number") return Number.isFinite(value)
  if (typeof value === "string") return value.length <= MAX_STRING_LENGTH
  return false
}

/**
 * Keep only schema-approved properties with valid values. Returns a
 * fresh object; never mutates the input. Dropped key names are
 * reported in development only (names only, never values).
 */
export function sanitizeTelemetryProperties(
  event: TelemetryEventName,
  props: Record<string, unknown>,
): Record<string, TelemetryPropValue> {
  const schema = TELEMETRY_EVENT_SCHEMAS[event]
  const clean: Record<string, TelemetryPropValue> = {}
  const dropped: string[] = []
  for (const key of Object.keys(props)) {
    if (!schema.keys.includes(key)) {
      dropped.push(key)
      continue
    }
    const value = props[key]
    if (!isTelemetryPropValue(value)) {
      dropped.push(key)
      continue
    }
    const enumValues = schema.enums[key]
    if (enumValues && (typeof value !== "string" || !enumValues.includes(value))) {
      dropped.push(key)
      continue
    }
    clean[key] = value
  }
  if (dropped.length > 0 && import.meta.env.DEV) {
    console.warn(
      `[telemetry] dropped unapproved properties for ${event}: ${dropped.join(", ")}`,
    )
  }
  return clean
}
