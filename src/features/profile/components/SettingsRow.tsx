import * as React from "react"
import { ChevronDown } from "lucide-react"
import { haptic } from "@/shared/lib/haptics"
import { useWorkspacePreferences } from "@/shared/lib/preferences"
import { cn } from "@/shared/lib/utils"

/**
 * Profile settings primitives: one card per concern, divided rows inside,
 * consistent trailing-control alignment. Rows subscribe to the shared
 * density preference so Compact tightens every settings surface at once.
 */

export type SettingsIconTint =
  | "blue"
  | "indigo"
  | "emerald"
  | "violet"
  | "teal"
  | "amber"
  | "slate"

const TINT_CLASSES: Record<SettingsIconTint, string> = {
  blue: "bg-primary-soft text-primary-hover",
  indigo: "bg-cat-violet-soft text-cat-violet",
  emerald: "bg-success-soft text-success-text",
  violet: "bg-cat-violet-soft text-cat-violet",
  teal: "bg-cat-teal-soft text-cat-teal",
  amber: "bg-warning-soft text-warning-text",
  slate: "bg-surface-low text-text-muted",
}

export function SettingsIcon({
  icon: Icon,
  tint,
  className,
}: {
  icon: React.ElementType
  tint: SettingsIconTint
  className?: string
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-lg",
        TINT_CLASSES[tint],
        className,
      )}
    >
      <Icon className="size-[18px]" />
    </span>
  )
}

export interface SettingsCardProps {
  icon: React.ElementType
  tint: SettingsIconTint
  title: React.ReactNode
  description?: React.ReactNode
  headerAction?: React.ReactNode
  children: React.ReactNode
  footer?: React.ReactNode
  className?: string
}

export function SettingsCard({
  icon,
  tint,
  title,
  description,
  headerAction,
  children,
  footer,
  className,
}: SettingsCardProps) {
  return (
    <section className={cn("overflow-hidden rounded-xl border border-border bg-surface shadow-elev-1", className)}>
      <div className="flex items-start gap-3 border-b border-border-subtle px-5 py-4">
        <SettingsIcon icon={icon} tint={tint} />
        <div className="min-w-0 flex-1">
          <h3 className="font-heading text-[15px] leading-5 font-semibold tracking-[-0.01em]">{title}</h3>
          {description && <p className="mt-0.5 text-[13px] leading-relaxed text-text-muted">{description}</p>}
        </div>
        {headerAction && <div className="shrink-0">{headerAction}</div>}
      </div>
      <div className="px-5 py-4">{children}</div>
      {footer && <div className="border-t border-border-subtle px-5 py-3.5">{footer}</div>}
    </section>
  )
}

export interface SettingsRowProps {
  icon?: React.ElementType
  tint?: SettingsIconTint
  title: React.ReactNode
  description?: React.ReactNode
  children?: React.ReactNode
  className?: string
}

/** One setting: leading icon, title + description, trailing control. */
export function SettingsRow({ icon, tint = "slate", title, description, children, className }: SettingsRowProps) {
  const prefs = useWorkspacePreferences()
  const padY =
    prefs.density === "compact"
      ? "py-2"
      : prefs.density === "balanced"
        ? "py-2.5"
        : prefs.density === "spacious"
          ? "py-5"
          : "py-3.5"
  return (
    <div className={cn("flex flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-3.5", padY, className)}>
      <div className="flex min-w-0 flex-1 items-center gap-3.5">
        {icon && <SettingsIcon icon={icon} tint={tint} />}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-text">{title}</p>
          {description && <p className="mt-0.5 text-[13px] leading-relaxed text-text-muted">{description}</p>}
        </div>
      </div>
      {children && (
        <div className="flex items-center gap-2 max-sm:w-full max-sm:justify-end sm:shrink-0">
          {children}
        </div>
      )}
    </div>
  )
}

/** Accessible immediate on/off switch (never a checkbox for instant prefs). */
export function SettingsSwitch({
  checked,
  onCheckedChange,
  label,
  disabled = false,
}: {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  label: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => {
        if (disabled) return
        haptic("selection")
        onCheckedChange(!checked)
      }}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-[var(--motion-press)] ease-[var(--ease-out)] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-45",
        checked ? "bg-primary" : "bg-surface-high ring-1 ring-border-standard",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none block size-5 rounded-full bg-white shadow-elev-2 transition-transform duration-[var(--motion-press)] ease-[var(--ease-out)] motion-reduce:transition-none",
          checked ? "translate-x-[22px]" : "translate-x-[2px]",
        )}
      />
    </button>
  )
}

export interface SegmentedOption<T extends string> {
  value: T
  label: React.ReactNode
  disabled?: boolean
  title?: string
}

/** Small option-set control: segmented pill group with pressed semantics. */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className,
}: {
  options: SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
  ariaLabel: string
  className?: string
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(
        "inline-flex max-w-full flex-wrap gap-1 rounded-lg border border-border bg-surface-low p-1 max-sm:w-full sm:gap-0.5",
        className,
      )}
    >
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            disabled={option.disabled}
            title={option.title}
            onClick={() => onChange(option.value)}
            className={cn(
              "h-8 rounded-md px-2.5 text-[13px] leading-tight font-medium whitespace-nowrap transition-colors duration-[var(--motion-press)] ease-[var(--ease-out)] outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-45 max-sm:min-w-0 max-sm:flex-1 max-sm:whitespace-normal",
              active
                ? "bg-surface text-foreground shadow-elev-1"
                : "text-text-muted hover:text-foreground",
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

/**
 * Flat settings group (Profile V4): heading + divided rows on a plain
 * bordered surface — hierarchy from type and spacing, not card chrome.
 * Reserve SettingsCard's elevation for identity/preview/status surfaces.
 */
export function SettingsGroup({
  title,
  description,
  children,
  footer,
  className,
  contentClassName,
}: {
  title: React.ReactNode
  description?: React.ReactNode
  children: React.ReactNode
  footer?: React.ReactNode
  className?: string
  contentClassName?: string
}) {
  return (
    <section aria-label={typeof title === "string" ? title : undefined} className={cn("rounded-xl border border-border bg-surface", className)}>
      <div className="px-5 pt-4 pb-1">
        <h3 className="font-heading text-[15px] leading-5 font-semibold">{title}</h3>
        {description && <p className="mt-1 max-w-xl text-[13px] leading-relaxed text-text-muted">{description}</p>}
      </div>
      <div className={cn("divide-y divide-border-subtle px-5 pb-2", contentClassName)}>{children}</div>
      {footer && <div className="border-t border-border-subtle px-5 py-3">{footer}</div>}
    </section>
  )
}

/** Progressive-disclosure section: technical detail stays one click away. */
export function SettingsDisclosure({
  title,
  description,
  defaultOpen = false,
  children,
}: {
  title: string
  description?: string
  defaultOpen?: boolean
  children: React.ReactNode
}) {
  const [open, setOpen] = React.useState(defaultOpen)
  return (
    <div className="border-t border-border-subtle">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 rounded-b-xl px-5 py-3.5 text-left outline-none transition-colors hover:bg-hover-subtle focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span>
          <span className="block text-sm font-medium">{title}</span>
          {description && <span className="block text-[13px] text-text-muted">{description}</span>}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn("size-4 shrink-0 text-text-muted transition-transform duration-150", open && "rotate-180")}
        />
      </button>
      {open && <div className="px-5 pb-4">{children}</div>}
    </div>
  )
}
