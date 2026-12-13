// Tremor Textarea [v1.0.0]

import * as React from "react"
import { cn } from "@/shared/lib/utils"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      tremor-id="tremor-raw"
      className={cn(
        "flex field-sizing-content min-h-[4rem] w-full rounded-md border px-3 py-1.5 shadow-elev-recessed outline-hidden transition-[border-color,background-color,box-shadow] duration-[var(--motion-hover)] ease-[var(--ease-out)] sm:text-sm",
        "text-text dark:text-gray-50",
        "border-border-standard dark:border-gray-800",
        "bg-input-bg dark:bg-gray-950",
        "placeholder:text-outline dark:placeholder-gray-500",
        "hover:border-border-strong",
        "disabled:border-border-standard disabled:bg-surface-disabled disabled:text-outline",
        "dark:disabled:border-gray-700 dark:disabled:bg-gray-800 dark:disabled:text-gray-500",
        "focus:border-primary focus:bg-surface focus:ring-2 focus:ring-primary/20 dark:focus:border-blue-700 dark:focus:ring-blue-700/30",
        "aria-invalid:border-danger aria-invalid:bg-surface focus:aria-invalid:ring-2 focus:aria-invalid:ring-danger/20 dark:aria-invalid:ring-red-400/20",
        className,
      )}
      {...props}
    />
  )
}

export { Textarea }
