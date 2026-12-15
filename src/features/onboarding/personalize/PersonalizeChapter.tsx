import * as React from "react"
import { Check } from "lucide-react"
import {
  isDarkTheme,
  setWorkspacePreference,
  useWorkspacePreferences,
  type AccentId,
  type CalendarDefaultView,
  type Density,
  type LandingPage,
  type MotionPref,
  type TextSize,
  type ThemeMode,
} from "@/shared/lib/preferences"
import { cn } from "@/shared/lib/utils"
import { PersonalizePreview } from "./PersonalizePreview"

/**
 * Onboarding Chapter 04 — "Make it yours".
 *
 * Self-contained: reads the unified workspace preferences via
 * `useWorkspacePreferences()` and writes every choice immediately via
 * `setWorkspacePreference()` (the existing setter also persists and
 * applies theme/accent/density/text-size/motion to the document root,
 * so the whole surface — preview included — updates live). No new
 * storage or fields: every control below maps 1:1 to a field in
 * `src/shared/lib/preferences.ts` (`theme`, `accent`, `landingPage`,
 * `textSize`, `density`, `motion`, `calendarView`).
 *
 * Options and labels mirror Profile → Appearance & preferences.
 * Controls are native radio inputs (arrow-key navigation and roving
 * focus come from the browser) styled as segmented pills / swatches.
 */

const THEME_OPTIONS: { value: ThemeMode; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "system", label: "System" },
  { value: "dark", label: "Dark" },
]

/** Mirrors the Profile accent set (ids, labels, swatches). */
const ACCENTS: { id: AccentId; label: string; swatch: string }[] = [
  { id: "blue", label: "DentalLife Blue", swatch: "#2563eb" },
  { id: "ocean", label: "Ocean", swatch: "#0369a1" },
  { id: "indigo", label: "Indigo", swatch: "#4f46e5" },
  { id: "teal", label: "Teal", swatch: "#0f766e" },
  { id: "emerald", label: "Emerald", swatch: "#047857" },
  { id: "violet", label: "Violet", swatch: "#7c3aed" },
  { id: "rose", label: "Rose", swatch: "#be185d" },
  { id: "slate", label: "Graphite", swatch: "#475569" },
]

const LANDING_OPTIONS: { value: LandingPage; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "patients", label: "Patients" },
  { value: "calendar", label: "Calendar" },
]

const TEXT_SIZE_OPTIONS: { value: TextSize; label: string }[] = [
  { value: "small", label: "Small" },
  { value: "standard", label: "Standard" },
  { value: "large", label: "Large" },
  { value: "xlarge", label: "Extra large" },
]

const DENSITY_OPTIONS: { value: Density; label: string }[] = [
  { value: "compact", label: "Compact" },
  { value: "balanced", label: "Balanced" },
  { value: "comfortable", label: "Comfortable" },
  { value: "spacious", label: "Spacious" },
]

const MOTION_OPTIONS: { value: MotionPref; label: string }[] = [
  { value: "system", label: "System" },
  { value: "full", label: "Full" },
  { value: "reduced", label: "Reduced" },
]

/** `calendarView` is nullable in the store: null is the Automatic choice. */
type CalendarChoice = CalendarDefaultView | "automatic"

const CALENDAR_OPTIONS: { value: CalendarChoice; label: string }[] = [
  { value: "automatic", label: "Automatic" },
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "agenda", label: "Agenda" },
]

interface RadioOption {
  value: string
  label: string
}

function RadioGroup<T extends string>({
  idPrefix,
  name,
  heading,
  hint,
  options,
  value,
  onSelect,
}: {
  idPrefix: string
  name: string
  heading: string
  hint?: string
  options: readonly { value: T; label: string }[]
  value: T
  onSelect: (value: T) => void
}) {
  const headingId = `${idPrefix}-heading`
  return (
    <div>
      <h2 id={headingId} className="text-sm font-medium text-text">
        {heading}
      </h2>
      {hint && <p className="mt-0.5 text-[13px] leading-relaxed text-text-muted">{hint}</p>}
      <div
        role="radiogroup"
        aria-labelledby={headingId}
        className="mt-2 flex gap-1 rounded-xl border border-border bg-surface-low p-1"
      >
        {options.map((option) => {
          const selected = option.value === value
          return (
            <label key={option.value} className="min-w-0 flex-1 cursor-pointer">
              <input
                type="radio"
                name={name}
                value={option.value}
                checked={selected}
                onChange={() => onSelect(option.value)}
                className="peer sr-only"
              />
              <span
                className={cn(
                  "flex min-h-11 items-center justify-center rounded-lg px-1.5 text-center text-[13px] leading-tight font-medium transition-[background-color,color,box-shadow] duration-[var(--motion-press)] ease-[var(--ease-out)] peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-surface",
                  selected
                    ? "bg-surface text-text shadow-elev-1"
                    : "text-text-muted hover:text-text",
                )}
              >
                {option.label}
              </span>
            </label>
          )
        })}
      </div>
    </div>
  )
}

export function PersonalizeChapter() {
  const prefs = useWorkspacePreferences()
  const [announcement, setAnnouncement] = React.useState("")
  // Trailing debounce: arrow-key traversal fires a change per radio
  // passed; only the settled choice should be announced (~600ms).
  const announceTimerRef = React.useRef<number | null>(null)
  React.useEffect(() => {
    return () => {
      if (announceTimerRef.current !== null) {
        window.clearTimeout(announceTimerRef.current)
        announceTimerRef.current = null
      }
    }
  }, [])

  const idPrefix = React.useId().replace(/[^a-zA-Z0-9]/g, "")
  const dark = isDarkTheme(prefs.theme)
  const accentLabel = ACCENTS.find((a) => a.id === prefs.accent)?.label ?? "DentalLife Blue"

  function commit(message: string) {
    if (announceTimerRef.current !== null) {
      window.clearTimeout(announceTimerRef.current)
    }
    announceTimerRef.current = window.setTimeout(() => {
      announceTimerRef.current = null
      setAnnouncement(message)
    }, 600)
  }

  function labelOf(options: readonly RadioOption[], value: string): string {
    return options.find((o) => o.value === value)?.label ?? value
  }

  return (
    <section aria-labelledby={`${idPrefix}-title`} className="w-full">
      <h1
        id={`${idPrefix}-title`}
        data-onboarding-heading
        tabIndex={-1}
        className="font-heading text-xl font-semibold tracking-[-0.01em] focus:outline-none sm:text-2xl"
      >
        Make it yours
      </h1>
      <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-text-muted">
        These choices apply right away, and you can change any of them later in Profile.
      </p>

      <div className="mt-6 flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-8">
        {/* Controls first in reading/tab order; the non-interactive
            preview sits above them on mobile and sticks on desktop. */}
        <div className="order-2 space-y-6 lg:order-1">
          <RadioGroup<ThemeMode>
            idPrefix={`${idPrefix}-theme`}
            name={`${idPrefix}-theme`}
            heading="Appearance"
            hint={
              prefs.theme === "system"
                ? `Follows your device — ${isDarkTheme("system") ? "dark" : "light"} right now.`
                : undefined
            }
            options={THEME_OPTIONS}
            value={prefs.theme}
            onSelect={(value) => {
              setWorkspacePreference("theme", value)
              commit(`${labelOf(THEME_OPTIONS, value)} appearance applied`)
            }}
          />

          <div>
            <h2 id={`${idPrefix}-accent-heading`} className="text-sm font-medium text-text">
              Accent colour
            </h2>
            <p className="mt-0.5 text-[13px] leading-relaxed text-text-muted">
              {accentLabel} now. Personalises controls, navigation and focus — status colours stay
              the same.
            </p>
            <div
              role="radiogroup"
              aria-labelledby={`${idPrefix}-accent-heading`}
              className="mt-2 grid grid-cols-4 gap-2"
            >
              {ACCENTS.map((accent) => {
                const selected = prefs.accent === accent.id
                return (
                  <label key={accent.id} className="min-w-0 cursor-pointer">
                    <input
                      type="radio"
                      name={`${idPrefix}-accent`}
                      value={accent.id}
                      aria-label={accent.label}
                      checked={selected}
                      onChange={() => {
                        setWorkspacePreference("accent", accent.id)
                        commit(`${accent.label} accent applied`)
                      }}
                      className="peer sr-only"
                    />
                    <span
                      aria-hidden="true"
                      className={cn(
                        "flex h-11 w-full items-center justify-center rounded-lg text-white shadow-elev-1 transition-[box-shadow,transform] duration-[var(--motion-press)] ease-[var(--ease-out)] peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-surface motion-safe:hover:scale-[1.03] motion-reduce:hover:scale-100",
                        selected
                          ? "ring-2 ring-ring ring-offset-2 ring-offset-surface"
                          : "ring-1 ring-border",
                      )}
                      style={{ backgroundColor: accent.swatch }}
                    >
                      {selected && <Check className="size-5" />}
                    </span>
                    <span
                      className={cn(
                        // Wrap, don't truncate: at enlarged text sizes
                        // "DentalLife Blue" must stay fully readable.
                        "mt-1 block px-0.5 text-center text-xs leading-tight break-words",
                        selected ? "font-semibold text-text" : "text-text-muted",
                      )}
                    >
                      {accent.label}
                    </span>
                  </label>
                )
              })}
            </div>
          </div>

          <RadioGroup<LandingPage>
            idPrefix={`${idPrefix}-landing`}
            name={`${idPrefix}-landing`}
            heading="Default landing page"
            options={LANDING_OPTIONS}
            value={prefs.landingPage}
            onSelect={(value) => {
              setWorkspacePreference("landingPage", value)
              commit(`Opening page set to ${labelOf(LANDING_OPTIONS, value)}`)
            }}
          />

          <RadioGroup<TextSize>
            idPrefix={`${idPrefix}-text-size`}
            name={`${idPrefix}-text-size`}
            heading="Text size"
            options={TEXT_SIZE_OPTIONS}
            value={prefs.textSize}
            onSelect={(value) => {
              setWorkspacePreference("textSize", value)
              commit(`${labelOf(TEXT_SIZE_OPTIONS, value)} text applied`)
            }}
          />

          <RadioGroup<Density>
            idPrefix={`${idPrefix}-density`}
            name={`${idPrefix}-density`}
            heading="Layout density"
            options={DENSITY_OPTIONS}
            value={prefs.density}
            onSelect={(value) => {
              setWorkspacePreference("density", value)
              commit(`${labelOf(DENSITY_OPTIONS, value)} density applied`)
            }}
          />

          <RadioGroup<MotionPref>
            idPrefix={`${idPrefix}-motion`}
            name={`${idPrefix}-motion`}
            heading="Animations"
            hint="System follows your operating system's reduced-motion setting."
            options={MOTION_OPTIONS}
            value={prefs.motion}
            onSelect={(value) => {
              setWorkspacePreference("motion", value)
              commit(`${labelOf(MOTION_OPTIONS, value)} motion applied`)
            }}
          />

          <RadioGroup<CalendarChoice>
            idPrefix={`${idPrefix}-calendar`}
            name={`${idPrefix}-calendar`}
            heading="Default calendar view"
            hint="Automatic picks a view for your screen. You can switch views any time in Calendar."
            options={CALENDAR_OPTIONS}
            value={prefs.calendarView ?? "automatic"}
            onSelect={(value) => {
              setWorkspacePreference("calendarView", value === "automatic" ? null : value)
              commit(
                value === "automatic"
                  ? "Calendar view set to Automatic"
                  : `Calendar opens in ${labelOf(CALENDAR_OPTIONS, value)} view`,
              )
            }}
          />
        </div>

        <div className="order-1 w-full max-w-sm lg:order-2 lg:sticky lg:top-6 lg:max-w-none lg:self-start">
          <PersonalizePreview
            accent={prefs.accent}
            density={prefs.density}
            landingPage={prefs.landingPage}
            calendarView={prefs.calendarView}
            theme={prefs.theme}
            dark={dark}
          />
        </div>
      </div>

      <p aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </p>
    </section>
  )
}
