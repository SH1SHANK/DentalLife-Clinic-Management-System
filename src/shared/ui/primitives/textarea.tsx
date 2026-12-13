import * as React from "react"

import { cn } from "@/shared/lib/utils"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "border-(--color-border-standard) placeholder:text-muted-foreground/70 hover:border-(--color-border-strong) focus-visible:border-primary focus-visible:ring-primary/15 aria-invalid:ring-destructive/15 dark:aria-invalid:ring-destructive/30 aria-invalid:border-destructive dark:bg-input/30 flex field-sizing-content min-h-20 w-full rounded-md border bg-surface px-3 py-2 text-base text-foreground shadow-[0_1px_2px_rgb(15_23_42/0.04)] transition-[border-color,box-shadow] outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:bg-(--color-surface-disabled) disabled:opacity-60 md:text-sm",
        className,
      )}
      {...props}
    />
  )
}

export { Textarea }
