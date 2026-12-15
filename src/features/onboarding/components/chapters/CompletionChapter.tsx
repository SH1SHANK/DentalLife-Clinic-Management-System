import * as React from "react"
import { Link } from "react-router"
import { Check } from "lucide-react"
import { useAuth } from "@/features/auth"
import {
  useWorkspacePreferences,
  type LandingPage,
  type ThemeMode,
} from "@/shared/lib/preferences"
import { formatRoleLabel } from "@/shared/lib/clinic-role"
import { useSpringValue } from "@/shared/lib/spring"
import { Button } from "@/shared/ui/primitives/button"

/**
 * Chapter 6 — Completion. The primary action finishes the tour:
 * the page completes the onboarding marker before navigating.
 */
export interface CompletionChapterProps {
  onFinish: () => void
  /** Called instead of a plain link so completion is recorded first. */
  onOpenTeam?: () => void
  primaryLabel?: string
}

const THEME_LABELS: Record<ThemeMode, string> = {
  system: "System",
  light: "Light",
  dark: "Dark",
}

const LANDING_LABELS: Record<LandingPage, string> = {
  today: "Today",
  patients: "Patients",
  calendar: "Calendar",
}

export function CompletionChapter({
  onFinish,
  onOpenTeam,
  primaryLabel = "Go to Today",
}: CompletionChapterProps) {
  const { role, can } = useAuth()
  const prefs = useWorkspacePreferences()
  const [springValue, setSpringTarget] = useSpringValue(0, "pop")

  React.useEffect(() => {
    setSpringTarget(1)
  }, [setSpringTarget])

  const summary: ReadonlyArray<{ term: string; value: string }> = [
    ...(role ? [{ term: "Role", value: formatRoleLabel(role) }] : []),
    { term: "Appearance", value: THEME_LABELS[prefs.theme] },
    { term: "Landing page", value: LANDING_LABELS[prefs.landingPage] },
  ]

  return (
    <div className="flex flex-col items-center pt-6 text-center">
      <div
        aria-hidden="true"
        className="relative"
        style={{
          transform: `scale(${0.7 + 0.3 * springValue})`,
          opacity: Math.min(1, Math.max(0, springValue)),
        }}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-2.5 rounded-full bg-primary-soft"
          style={{
            transform: `scale(${0.9 + 0.25 * springValue})`,
            opacity: Math.min(1, Math.max(0, springValue)) * 0.55,
          }}
        />
        <img
          src="/brand-assets/logo-no-bg.webp"
          alt=""
          width={56}
          height={56}
          className="relative size-14 rounded-2xl border border-border bg-surface-low object-contain p-2"
        />
        <span className="absolute -right-1.5 -bottom-1.5 flex size-6 items-center justify-center rounded-full bg-primary text-on-primary shadow-elev-1">
          <Check aria-hidden="true" className="size-3.5" />
        </span>
      </div>

      <h1
        data-onboarding-heading
        tabIndex={-1}
        className="mt-5 font-heading text-4xl leading-[1.08] font-bold tracking-[-0.02em] text-foreground focus:outline-none sm:text-5xl"
      >
        Everything you need, in one place.
      </h1>
      <p className="mt-3 text-base leading-relaxed text-text-muted">
        Your workspace is ready. You're all set to manage your clinic's day with DentalLife.
      </p>

      <dl className="mt-6 w-full max-w-sm rounded-xl border border-border bg-surface-low px-4 py-1 text-left">
        {summary.map((row, index) => (
          <div
            key={row.term}
            className={
              index < summary.length - 1
                ? "flex items-baseline justify-between gap-4 border-b border-border py-3"
                : "flex items-baseline justify-between gap-4 py-3"
            }
          >
            <dt className="text-sm text-text-muted">{row.term}</dt>
            <dd className="text-sm font-medium text-foreground tabular-nums">{row.value}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-6 flex w-full max-w-sm flex-col gap-2 sm:w-auto sm:max-w-none sm:flex-row sm:justify-center">
        <Button
          type="button"
          variant="primary"
          className="h-11 min-h-11 px-6 pointer-coarse:min-h-12"
          onClick={onFinish}
        >
          {primaryLabel}
        </Button>
        {can("team.view") ? (
          onOpenTeam ? (
            <Button
              type="button"
              variant="secondary"
              className="h-11 min-h-11 px-5 pointer-coarse:min-h-12"
              onClick={onOpenTeam}
            >
              Open Team &amp; Access
            </Button>
          ) : (
            <Button
              asChild
              variant="secondary"
              className="h-11 min-h-11 px-5 pointer-coarse:min-h-12"
            >
              <Link to="/team">Open Team &amp; Access</Link>
            </Button>
          )
        ) : null}
      </div>
    </div>
  )
}
