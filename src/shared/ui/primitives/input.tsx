import * as React from "react"

import { cn } from "@/shared/lib/utils"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "file:text-foreground placeholder:text-muted-foreground/70 selection:bg-primary selection:text-primary-foreground dark:bg-input/30 h-10 pointer-coarse:h-11 w-full min-w-0 rounded-md border border-(--color-border-standard) bg-[#f6f8fb] px-3 py-1.5 text-base text-foreground shadow-[inset_0_1px_2px_rgb(15_23_42/0.04)] transition-[background-color,border-color,box-shadow] duration-[var(--motion-hover)] ease-[var(--ease-out)] outline-none hover:border-(--color-border-strong) hover:bg-[#f1f5f9] file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-(--color-surface-disabled) disabled:opacity-60 md:text-sm",
        "focus-visible:border-primary focus-visible:bg-white focus-visible:ring-[3px] focus-visible:ring-primary/15 focus-visible:shadow-none",
        "aria-invalid:border-destructive/75 aria-invalid:bg-white focus-visible:aria-invalid:border-destructive focus-visible:aria-invalid:ring-[3px] focus-visible:aria-invalid:ring-destructive/15 dark:aria-invalid:ring-destructive/30",
        className,
      )}
      {...props}
    />
  )
}

export { Input }
