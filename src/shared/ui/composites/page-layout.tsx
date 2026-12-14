import * as React from "react"
import { cn } from "@/shared/lib/utils"

/**
 * Page-level header matching Planner & Tremor Page Shells:
 * crisp title + optional subtitle on the left, primary/secondary actions on the right.
 */
export interface PageHeaderProps {
  title: React.ReactNode
  description?: React.ReactNode
  actions?: React.ReactNode
  className?: string
}

export function PageHeader({
  title,
  description,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between",
        className,
      )}
    >
      <div className="min-w-0">
        <h2 className="font-heading text-lg font-semibold tracking-[-0.015em] text-text">
          {title}
        </h2>
        {description && (
          <p className="mt-0.5 text-sm text-text-muted">{description}</p>
        )}
      </div>
      {actions && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {actions}
        </div>
      )}
    </div>
  )
}

/**
 * Horizontal metric strip inspired by Planner's MetricsCards (`dl` with
 * clean typographic hierarchy, tabular numerals, and optional status bars).
 */
export function KpiStrip({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <dl
      className={cn(
        "flex flex-wrap items-start gap-x-10 gap-y-5 sm:gap-x-12",
        className,
      )}
    >
      {children}
    </dl>
  )
}

export interface KpiStripItemProps {
  label: React.ReactNode
  value: React.ReactNode
  hint?: React.ReactNode
  tone?: "default" | "accent" | "warn"
  className?: string
}

export function KpiStripItem({
  label,
  value,
  hint,
  tone = "default",
  className,
}: KpiStripItemProps) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="text-xs font-medium text-text-muted sm:text-sm">{label}</dt>
      <dd className="mt-1.5 flex items-baseline gap-1.5 tabular-nums">
        <span
          className={cn(
            "text-2xl font-semibold tracking-[-0.02em]",
            tone === "accent" && "text-primary-hover",
            tone === "warn" && "text-warning-text",
            tone === "default" && "text-text",
          )}
        >
          {value}
        </span>
        {hint && <span className="text-xs font-medium text-text-muted">{hint}</span>}
      </dd>
    </div>
  )
}

/**
 * Reusable search & filter toolbar above tables/collections (Planner Overview & Tremor Filterbar).
 */
export interface CollectionToolbarProps {
  search?: React.ReactNode
  filters?: React.ReactNode
  actions?: React.ReactNode
  className?: string
}

export function CollectionToolbar({
  search,
  filters,
  actions,
  className,
}: CollectionToolbarProps) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between",
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        {search}
        {filters}
      </div>
      {actions && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {actions}
        </div>
      )}
    </div>
  )
}

/**
 * Tremor Form Layout 2/3 two-column section:
 * Left column (`md:col-span-1`) holds heading + description;
 * Right column (`md:col-span-2`) holds the responsive field grid.
 * Separated by hairlines rather than nested cards.
 */
export interface FormSectionProps {
  id?: string
  title: React.ReactNode
  description?: React.ReactNode
  aside?: React.ReactNode
  /** Small semantic icon aligned with the section title. */
  icon?: React.ElementType
  iconClassName?: string
  children: React.ReactNode
  className?: string
}

export function FormSection({
  id,
  title,
  description,
  aside,
  icon: Icon,
  iconClassName,
  children,
  className,
}: FormSectionProps) {
  return (
    <section
      id={id}
      aria-labelledby={id ? `${id}-heading` : undefined}
      className={cn("scroll-mt-6", className)}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <h2
            id={id ? `${id}-heading` : undefined}
            className="flex items-center gap-2 text-base font-semibold text-text"
          >
            {Icon && (
              <Icon
                aria-hidden="true"
                className={`size-[18px] shrink-0 ${iconClassName ?? "text-text-muted"}`}
              />
            )}
            {title}
          </h2>
          {description && (
            <p className="mt-0.5 text-sm leading-relaxed text-text-muted">
              {description}
            </p>
          )}
        </div>
        {aside && <div className="shrink-0">{aside}</div>}
      </div>
      <div className="mt-5 min-w-0">{children}</div>
    </section>
  )
}

/**
 * Settings section with consistent spacing, heading, description, and optional footer action.
 */
export interface SettingsSectionProps {
  id?: string
  title: React.ReactNode
  description?: React.ReactNode
  badge?: React.ReactNode
  children: React.ReactNode
  footer?: React.ReactNode
  className?: string
}

export function SettingsSection({
  id,
  title,
  description,
  badge,
  children,
  footer,
  className,
}: SettingsSectionProps) {
  return (
    <section
      id={id}
      aria-labelledby={id ? `${id}-heading` : undefined}
      className={cn(
        "grid grid-cols-1 gap-x-8 gap-y-6 md:grid-cols-3",
        className,
      )}
    >
      <div className="md:col-span-1">
        <div className="flex items-center gap-2">
          <h2
            id={id ? `${id}-heading` : undefined}
            className="text-sm font-semibold text-text"
          >
            {title}
          </h2>
          {badge}
        </div>
        {description && (
          <p className="mt-1 text-sm leading-relaxed text-text-muted">
            {description}
          </p>
        )}
      </div>
      <div className="space-y-6 md:col-span-2">
        {children}
        {footer && (
          <div className="flex items-center justify-end gap-2 pt-2">
            {footer}
          </div>
        )}
      </div>
    </section>
  )
}
