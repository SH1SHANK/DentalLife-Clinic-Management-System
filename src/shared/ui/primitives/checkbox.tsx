// Tremor Checkbox [v1.0.0]

import * as React from "react"
import * as CheckboxPrimitives from "@radix-ui/react-checkbox"
import { cn } from "@/shared/lib/utils"

function Checkbox({
  className,
  checked,
  ...props
}: React.ComponentProps<typeof CheckboxPrimitives.Root>) {
  return (
    <CheckboxPrimitives.Root
      data-slot="checkbox"
      tremor-id="tremor-raw"
      checked={checked}
      className={cn(
        "peer relative inline-flex size-4 shrink-0 appearance-none items-center justify-center rounded-sm shadow-elev-recessed outline-hidden ring-1 ring-inset transition duration-[var(--motion-select)] ease-[var(--ease-out)] enabled:cursor-pointer",
        "text-white dark:text-gray-50",
        "bg-surface dark:bg-gray-950",
        "ring-border-standard dark:ring-gray-800",
        "data-disabled:bg-surface-disabled data-disabled:text-outline data-disabled:ring-border-standard",
        "dark:data-disabled:bg-gray-800 dark:data-disabled:text-gray-500 dark:data-disabled:ring-gray-700",
        "enabled:data-[state=checked]:bg-primary enabled:data-[state=checked]:ring-0 enabled:data-[state=checked]:ring-transparent",
        "enabled:data-[state=indeterminate]:bg-primary enabled:data-[state=indeterminate]:ring-0 enabled:data-[state=indeterminate]:ring-transparent",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 focus-visible:ring-offset-1",
        "aria-invalid:ring-danger",
        className,
      )}
      {...props}
    >
      <CheckboxPrimitives.Indicator
        data-slot="checkbox-indicator"
        className="flex size-full items-center justify-center animate-in fade-in-0 zoom-in-75 duration-[var(--motion-select)]"
      >
        {checked === "indeterminate" ? (
          <svg
            aria-hidden="true"
            width="16"
            height="16"
            viewBox="0 0 16 16"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <line
              stroke="currentColor"
              strokeLinecap="round"
              strokeWidth="2"
              x1="4"
              x2="12"
              y1="8"
              y2="8"
            />
          </svg>
        ) : (
          <svg
            aria-hidden="true"
            width="16"
            height="16"
            viewBox="0 0 16 16"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              d="M11.2 5.59998L6.79999 9.99998L4.79999 7.99998"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
            />
          </svg>
        )}
      </CheckboxPrimitives.Indicator>
    </CheckboxPrimitives.Root>
  )
}

export { Checkbox }
