import * as React from "react"
import { cn } from "@/shared/lib/utils"

/**
 * Live page-layout pieces actually adopted by feature pages.
 * (Former PageHeader/KpiStrip/CollectionToolbar/SettingsSection
 * exports had zero consumers and were removed in the cleanup pass.)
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
