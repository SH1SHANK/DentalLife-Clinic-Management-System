/**
 * Typed telemetry event registry + allowlist property sanitizer.
 *
 * Privacy contract (docs/POSTHOG.md): app code may only send events
 * declared here, with only the declared properties, validated by
 * type/enum/length/range. Unapproved keys and invalid values are
 * dropped before capture — arbitrary objects are never scrubbed
 * after the fact. Trusted context (route template, device
 * category) is added by the client wrapper, never by callers.
 *
 * Phase 3 taxonomy: every property is a coarse enum, a small
 * integer, or a capped enum-like string. No patient/appointment/
 * treatment identifiers, no search terms, no free-form text, no
 * clinical values, no exact timestamps, no raw URLs — by schema.
 */

export interface FoundationSyntheticCheckProps {
  /**
   * Fired automatically once per development session after init so
   * the transmission path can be verified end to end. Never fired
   * in production builds.
   */
  source: "phase1-verification"
}

const ONBOARDING_CHAPTERS = [
  "welcome",
  "connected_day",
  "role",
  "personalize",
  "drag",
  "passkey",
  "workspace",
  "patients",
  "calendar",
  "practice",
  "clinical",
  "find",
  "ready",
] as const

export type OnboardingChapterName = (typeof ONBOARDING_CHAPTERS)[number]

export interface TelemetryEventMap {
  foundation_synthetic_check: FoundationSyntheticCheckProps
  onboarding_started: { source: "first_run" | "replay" }
  onboarding_step_completed: {
    step: number
    chapter: OnboardingChapterName
  }
  onboarding_skipped: { at_step: number }
  onboarding_completed: { landing: "today" | "patients" | "calendar" }
  onboarding_chapter_entered: { chapter: OnboardingChapterName }
  onboarding_guided_action_completed: {
    chapter: OnboardingChapterName
    action: "navigate" | "click" | "practice" | "palette" | "personalize" | "passkey"
  }
  onboarding_exited: {
    chapter: OnboardingChapterName
    reason: "skip" | "not_now" | "exit"
  }
  first_workspace_action_completed: {
    action: "book" | "reschedule" | "visit" | "palette"
  }
  calendar_view_changed: { view: "day" | "week" | "month" | "agenda" }
  appointment_reschedule_completed: { via: "drag" | "dialog" }
  appointment_resize_completed: { via: "drag" }
  appointment_range_selected: { view: "day" | "week" }
  calendar_quick_action_used: {
    action:
      | "start_visit"
      | "resolve"
      | "view_details"
      | "send_invitation"
      | "book_followup"
      | "reschedule"
  }
  patient_search_performed: {
    result_bucket: "zero" | "1_to_10" | "11_plus"
    source: "directory"
  }
  patient_filter_applied: {
    filter: "all" | "recent" | "upcoming" | "active"
  }
  visit_workflow_completed: { origin: "new_visit" | "appointment" }
  treatment_workflow_completed: { count_bucket: "one" | "multiple" }
  command_palette_used: { trigger: "shortcut" | "button" }
  workspace_preference_changed: {
    key:
      | "theme"
      | "accent"
      | "landingPage"
      | "textSize"
      | "density"
      | "motion"
      | "calendarView"
    value: string
  }
  file_upload_completed: {
    input_source: "camera" | "gallery" | "files" | "drop"
    outcome: "completed" | "failed"
  }
  file_input_source_selected: {
    input_source: "camera" | "gallery" | "files" | "drop"
  }
  support_request_submitted: {
    source: "access_request" | "in_app"
    category?: "bug" | "how_to" | "feature_request" | "other"
    rating_bucket?: "1" | "2" | "3" | "4" | "5"
  }
  support_status_changed: {
    category: "bug" | "how_to" | "feature_request" | "other"
    to_status: "new" | "acknowledged" | "resolved"
  }
  help_surface_opened: { surface: "shortcuts" }
  // Passkey: enum/bucket props only. Cancelled registrations emit
  // passkey_registration_cancelled only — never also *_failed, so
  // error_class below intentionally excludes "cancelled".
  passkey_adoption_prompt_shown: { surface: "onboarding" | "post_login" }
  passkey_adoption_dismissed: {
    surface: "onboarding" | "post_login"
    action: "maybe_later" | "close"
  }
  passkey_registration_started: {
    surface: "onboarding" | "post_login" | "settings"
  }
  passkey_registration_completed: {
    surface: "onboarding" | "post_login" | "settings"
  }
  passkey_registration_cancelled: {
    surface: "onboarding" | "post_login" | "settings"
  }
  passkey_registration_failed: {
    surface: "onboarding" | "post_login" | "settings"
    error_class:
      | "unsupported"
      | "already_exists"
      | "too_many"
      | "expired"
      | "disabled"
      | "not_found"
      | "in_progress"
      | "unknown"
  }
  passkey_signin_completed: { mediation: "explicit" | "conditional" }
  passkey_management_opened: { surface: "settings" }
  passkey_removed: { remaining_bucket: "none" | "one_plus" }
}

export type TelemetryEventName = keyof TelemetryEventMap

type TelemetryPropValue = string | number | boolean

interface TelemetryNumberRule {
  readonly min: number
  readonly max: number
}

interface TelemetryEventSchema {
  /** Property keys allowed for this event. Everything else is dropped. */
  readonly keys: readonly string[]
  /** String properties restricted to fixed enum values. */
  readonly enums: Readonly<Record<string, readonly string[]>>
  /** Per-key maximum string length (default 200). */
  readonly maxLengths?: Readonly<Record<string, number>>
  /** Per-key integer range rules (value must be an integer in range). */
  readonly numbers?: Readonly<Record<string, TelemetryNumberRule>>
}

const CALENDAR_VIEWS = ["day", "week", "month", "agenda"] as const
const FILE_INPUT_SOURCES = ["camera", "gallery", "files", "drop"] as const

const TELEMETRY_EVENT_SCHEMAS: Record<TelemetryEventName, TelemetryEventSchema> = {
  foundation_synthetic_check: {
    keys: ["source"],
    enums: { source: ["phase1-verification"] },
  },
  onboarding_started: {
    keys: ["source"],
    enums: { source: ["first_run", "replay"] },
  },
  onboarding_step_completed: {
    keys: ["step", "chapter"],
    enums: {
      chapter: ONBOARDING_CHAPTERS,
    },
    numbers: { step: { min: 0, max: 8 } },
  },
  onboarding_skipped: {
    keys: ["at_step"],
    enums: {},
    numbers: { at_step: { min: 0, max: 9 } },
  },
  onboarding_completed: {
    keys: ["landing"],
    enums: { landing: ["today", "patients", "calendar"] },
  },
  onboarding_chapter_entered: {
    keys: ["chapter"],
    enums: { chapter: ONBOARDING_CHAPTERS },
  },
  onboarding_guided_action_completed: {
    keys: ["chapter", "action"],
    enums: {
      chapter: ONBOARDING_CHAPTERS,
      action: ["navigate", "click", "practice", "palette", "personalize", "passkey"],
    },
  },
  onboarding_exited: {
    keys: ["chapter", "reason"],
    enums: {
      chapter: ONBOARDING_CHAPTERS,
      reason: ["skip", "not_now", "exit"],
    },
  },
  first_workspace_action_completed: {
    keys: ["action"],
    enums: { action: ["book", "reschedule", "visit", "palette"] },
  },
  calendar_view_changed: {
    keys: ["view"],
    enums: { view: CALENDAR_VIEWS },
  },
  appointment_reschedule_completed: {
    keys: ["via"],
    enums: { via: ["drag", "dialog"] },
  },
  appointment_resize_completed: {
    keys: ["via"],
    enums: { via: ["drag"] },
  },
  appointment_range_selected: {
    keys: ["view"],
    enums: { view: ["day", "week"] },
  },
  calendar_quick_action_used: {
    keys: ["action"],
    enums: {
      action: [
        "start_visit",
        "resolve",
        "view_details",
        "send_invitation",
        "book_followup",
        "reschedule",
      ],
    },
  },
  patient_search_performed: {
    keys: ["result_bucket", "source"],
    enums: {
      result_bucket: ["zero", "1_to_10", "11_plus"],
      source: ["directory"],
    },
  },
  patient_filter_applied: {
    keys: ["filter"],
    enums: { filter: ["all", "recent", "upcoming", "active"] },
  },
  visit_workflow_completed: {
    keys: ["origin"],
    enums: { origin: ["new_visit", "appointment"] },
  },
  treatment_workflow_completed: {
    keys: ["count_bucket"],
    enums: { count_bucket: ["one", "multiple"] },
  },
  command_palette_used: {
    keys: ["trigger"],
    enums: { trigger: ["shortcut", "button"] },
  },
  workspace_preference_changed: {
    keys: ["key", "value"],
    enums: {
      key: [
        "theme",
        "accent",
        "landingPage",
        "textSize",
        "density",
        "motion",
        "calendarView",
      ],
    },
    maxLengths: { value: 24 },
  },
  file_upload_completed: {
    keys: ["input_source", "outcome"],
    enums: {
      input_source: FILE_INPUT_SOURCES,
      outcome: ["completed", "failed"],
    },
  },
  file_input_source_selected: {
    keys: ["input_source"],
    enums: { input_source: FILE_INPUT_SOURCES },
  },
  support_request_submitted: {
    keys: ["source", "category", "rating_bucket"],
    enums: {
      source: ["access_request", "in_app"],
      category: ["bug", "how_to", "feature_request", "other"],
      rating_bucket: ["1", "2", "3", "4", "5"],
    },
  },
  support_status_changed: {
    keys: ["category", "to_status"],
    enums: {
      category: ["bug", "how_to", "feature_request", "other"],
      to_status: ["new", "acknowledged", "resolved"],
    },
  },
  help_surface_opened: {
    keys: ["surface"],
    enums: { surface: ["shortcuts"] },
  },
  passkey_adoption_prompt_shown: {
    keys: ["surface"],
    enums: { surface: ["onboarding", "post_login"] },
  },
  passkey_adoption_dismissed: {
    keys: ["surface", "action"],
    enums: {
      surface: ["onboarding", "post_login"],
      action: ["maybe_later", "close"],
    },
  },
  passkey_registration_started: {
    keys: ["surface"],
    enums: { surface: ["onboarding", "post_login", "settings"] },
  },
  passkey_registration_completed: {
    keys: ["surface"],
    enums: { surface: ["onboarding", "post_login", "settings"] },
  },
  passkey_registration_cancelled: {
    keys: ["surface"],
    enums: { surface: ["onboarding", "post_login", "settings"] },
  },
  passkey_registration_failed: {
    keys: ["surface", "error_class"],
    enums: {
      surface: ["onboarding", "post_login", "settings"],
      error_class: [
        "unsupported",
        "already_exists",
        "too_many",
        "expired",
        "disabled",
        "not_found",
        "in_progress",
        "unknown",
      ],
    },
  },
  passkey_signin_completed: {
    keys: ["mediation"],
    enums: { mediation: ["explicit", "conditional"] },
  },
  passkey_management_opened: {
    keys: ["surface"],
    enums: { surface: ["settings"] },
  },
  passkey_removed: {
    keys: ["remaining_bucket"],
    enums: { remaining_bucket: ["none", "one_plus"] },
  },
}

const MAX_STRING_LENGTH = 200

export function isTelemetryEventName(
  name: string,
): name is TelemetryEventName {
  return Object.prototype.hasOwnProperty.call(TELEMETRY_EVENT_SCHEMAS, name)
}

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
    const maxLength = schema.maxLengths?.[key]
    if (typeof value === "string" && maxLength !== undefined && value.length > maxLength) {
      dropped.push(key)
      continue
    }
    const numberRule = schema.numbers?.[key]
    if (numberRule) {
      if (
        typeof value !== "number" ||
        !Number.isInteger(value) ||
        value < numberRule.min ||
        value > numberRule.max
      ) {
        dropped.push(key)
        continue
      }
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
