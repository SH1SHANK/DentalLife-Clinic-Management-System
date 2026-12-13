import * as React from "react"

import { cn } from "@/shared/lib/utils"

// Adapted from Tremor Textarea [v1.0.0] with subtle recessed interior
function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex field-sizing-content min-h-[4.5rem] w-full rounded-md border px-3 py-2 shadow-xs outline-hidden transition-[background-color,border-color,box-shadow] duration-150 sm:text-sm",
        "border-gray-300 bg-[#f6f8fb] text-gray-900 placeholder:text-gray-400 hover:border-gray-400 hover:bg-[#f1f5f9]",
        "dark:border-gray-800 dark:bg-gray-950 dark:text-gray-50 dark:placeholder:text-gray-500",
        "disabled:cursor-not-allowed disabled:border-gray-300 disabled:bg-gray-100 disabled:text-gray-400",
        "focus-visible:border-primary focus-visible:bg-white focus-visible:ring-2 focus-visible:ring-primary/20",
        "aria-invalid:border-destructive/75 aria-invalid:bg-white focus-visible:aria-invalid:border-destructive focus-visible:aria-invalid:ring-2 focus-visible:aria-invalid:ring-destructive/15",
        className,
      )}
      {...props}
    />
  )
}

export { Textarea }
