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
        "text-text",
        "border-border-standard",
        "bg-input-bg",
        "placeholder:text-outline",
        "hover:border-border-strong",
        "disabled:border-border-standard disabled:bg-surface-disabled disabled:text-outline",
        "focus:border-primary focus:bg-surface focus:ring-2 focus:ring-primary/20",
        "aria-invalid:border-danger aria-invalid:bg-surface focus:aria-invalid:ring-2 focus:aria-invalid:ring-danger/20",
        className,
      )}
      {...props}
    />
  )
}

export { Textarea }
